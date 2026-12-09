import { api, ApiError, emitGlobalError } from './api.js';
import { normalizeErrorEnvelope } from './errorEnvelope.js';

/**
 * 流式对话被中途掐断时抛这个，而不是安安静静地结束。
 *
 * 起因：SSE 在网关超时、serverless 被回收、用户网络断开时，ReadableStream 会
 * 正常 done 掉，但服务端既没发 done 也没发 error。旧实现 `while (true)` 之后
 * 直接 return —— 用户看到一段没有结论的半截回答，没有任何提示，和“成功”无法区分。
 * 现在的约定：**没有收到终态事件 = 失败**。
 */
export class StreamInterruptedError extends Error {
  constructor(message = '连接提前中断，这次回答可能不完整。请重试。') {
    super(message);
    this.name = 'StreamInterruptedError';
  }
}

// P0-2: SSE 流式对话 — 通过 fetch + ReadableStream 消费后端 /agent/stream 端点
// 事件类型: token, thought, options, done, error
async function streamChat(params, { onToken, onThought, onOptions, onDone, onError, signal }) {
  const baseUrl = (await import('../app/store.js')).state.settings?.apiBase
    || (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE)
    || '';
  const url = `${baseUrl}/api/v1/agent/stream`;
  const storedToken = localStorage.getItem('sm_token');
  let token = '';
  try { const t = JSON.parse(storedToken); token = t || storedToken || ''; } catch { token = storedToken || ''; }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(params),
    signal,
  });

  if (!res.ok) {
    let errData;
    try { errData = await res.json(); } catch { errData = null; }
    // 走与 api.request 相同的信封归一：后端 403/402 会把原因放在 error.message、
    // message 或 detail 三种位置之一，只读 detail 会让用户看到赤裸的「请求失败 (403)」。
    const envelope = normalizeErrorEnvelope(res.status, errData);
    const advice = envelope.details && envelope.details.advice
      ? `${envelope.details.label || envelope.message}。${envelope.details.advice}`
      : envelope.message;
    const apiErr = new ApiError(res.status, advice, {
      error: { ...envelope, code: envelope.code },
    });
    // 流式对话不走 api.request，但 402 付费门禁要和普通请求一样
    // 触发全局提示（main.js 的 onGlobalError 订阅者）。
    emitGlobalError(apiErr);
    throw apiErr;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  // 终态事件只有两种：done / error。收到之前一切都算“进行中”。
  let terminal = null;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        // 解析与分发分开：解析失败只丢弃这一行；分发时回调抛错必须向上传播，
        // 不能被解析的 try/catch 吞掉（旧实现的 catch {} 会把 onError 的 rethrow 吃掉）。
        let data;
        try { data = JSON.parse(line.slice(6)); } catch { continue; }
        switch (data.type) {
          case 'token': if (onToken) onToken(data.content || ''); break;
          case 'thought': if (onThought) onThought(data.content || ''); break;
          case 'options': if (onOptions) onOptions(data.options || []); break;
          case 'done':
            terminal = 'done';
            if (onDone) onDone({
              skills_used: data.skills_used || [],
              chart_info: data.chart_info || null,
              cnki_results: data.cnki_results || null,
              skill_hint: data.skill_hint || null,
              // B3-2：命中 max_tokens 时后端置位，前端必须显示出来，
              // 否则半截答案看起来和完整答案一样。
              truncated: !!data.truncated,
            });
            break;
          case 'error':
            terminal = 'error';
            if (onError) onError(new Error(data.message || '服务端未给出原因'));
            break;
        }
        if (terminal) break;
      }
      if (terminal) break;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    if (err instanceof StreamInterruptedError) throw err;
    // 读流本身抛错（连接被重置等）：统一成可识别的中断错误，
    // 调用方据此显示“本次回答不完整”，而不是当成正常结束。
    throw new StreamInterruptedError(
      `连接提前中断，这次回答可能不完整。${err && err.message ? `（${err.message}）` : ''}`
    );
  }

  if (terminal !== 'done') {
    // error 已被 onError 处理并由调用方抛出；这里兜住“只收到 error 但没人抛”的情况。
    if (terminal === 'error') throw new StreamInterruptedError('服务返回了错误，这次回答未完成。');
    throw new StreamInterruptedError();
  }
}

export const agentApi = {
  // 支持两种调用方式：对象参数 {agent_id, session_id, message, context} 或 位置参数
  chat: (messageOrParams, agentId, sessionId, context) => {
    if (typeof messageOrParams === 'object') {
      return api.post('/api/v1/agent/chat', messageOrParams);
    }
    return api.post('/api/v1/agent/chat', {
      message: messageOrParams, agent_id: agentId, session_id: sessionId, context,
    });
  },
  // P0-2: SSE 流式对话
  streamChat,
  getConversation: (sessionId) =>
    api.get(`/api/v1/agent/conversation/${sessionId}`),
  getSessions: (agentId) =>
    api.get(`/api/v1/agent/sessions${agentId ? `?agent_id=${agentId}` : ''}`),
  clearConversation: (sessionId) =>
    api.delete(`/api/v1/agent/conversation/${sessionId}`),
  listAgents: () => api.get('/api/v1/agent/agents'),
  // P2-T3：获取指定学科的热门选题（4 学科各 25 个 Top 议题）
  getTopics: (disciplineId) =>
    api.get(`/api/v1/agent/topics/${disciplineId || 'humanities'}`),
  // P1-T6 补全：会话重命名与删除（对应后端 PATCH/DELETE /agent/sessions/{id})
  renameSession: (sessionId, title) =>
    api.patch(`/api/v1/agent/sessions/${sessionId}`, { title }),
  deleteSession: (sessionId) =>
    api.delete(`/api/v1/agent/sessions/${sessionId}`),
};