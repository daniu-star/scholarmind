/**
 * V15 · 把错误翻成人话
 *
 * 后端给的是 code（UNAUTHORIZED / RATE_LIMITED / TASK_TIMEOUT …）与英文 reason，
 * 页面上不能直接甩给用户。这里按「发生了什么 + 该怎么办」两句式映射，
 * 不认识的 code 才退回后端原话。
 */

const BY_CODE = {
  UNAUTHORIZED: ['登录已过期', '重新登录后回来，稿件还在'],
  FORBIDDEN: ['这篇不在你的权限内', '换一个账号或回到工作台'],
  PAYMENT_REQUIRED: ['这篇还没解锁', '先在解锁页买单篇，再回来采纳'],
  PAYMENT_DISABLED: ['支付还没开放', '稿子先存着，开了就能直接付'],
  ENTITLEMENT_REQUIRED: ['这个动作要额度', '单篇 4.99 元，或月付 39.90 元'],
  NOT_FOUND: ['这个任务找不到了', '可能已被清理，回工作台重新上传'],
  PAYLOAD_TOO_LARGE: ['文件太大', '单篇 20 MB 以内，先拆分再传'],
  UNSUPPORTED_MEDIA_TYPE: ['这个格式读不了', '支持 docx、doc、pdf、md、txt'],
  VALIDATION_ERROR: ['文件没通过校验', '确认是未加密的 Word 或 PDF'],
  RATE_LIMITED: ['请求太频繁', '等十几秒再点一次'],
  QUOTA_EXCEEDED: ['本月额度用完了', '下月自动恢复，或先买单篇'],
  TASK_TIMEOUT: ['这次跑超时了', '稿件已保存，回工作台再跑一次'],
  TASK_FAILED: ['这次没跑完', '稿件已保存，回工作台再跑一次'],
  MODEL_UNAVAILABLE: ['模型暂时不可用', '稍后重试，已生成的部分仍在'],
  LLM_TRUNCATED: ['输出被截断', '这一稿偏长，建议按章节分开诊断'],
  SERVICE_UNAVAILABLE: ['服务暂时不可用', '稍后重试'],
  BAD_GATEWAY: ['网关异常', '稍后重试'],
  GATEWAY_TIMEOUT: ['服务响应超时', '稍后重试'],
  SERVER_ERROR: ['服务端出错了', '稍后重试，或把错误编号发给我们'],
  // 导出这一支（src/backend/research/export_service.py）
  EXPORT_SECTION_UNAVAILABLE: ['这一版还没有全文诊断', '先跑一次诊断，或只导出原稿'],
  UNSUPPORTED_JOURNAL_STYLE: ['这个期刊模板还不支持', '现在只有「原样版式」，不套期刊格式'],
  UNSUPPORTED_FORMAT: ['这个导出格式不支持', '选 Word 或 PDF'],
  EXPORT_CONTENT: ['导出的正文是空的', '确认稿件解析成功再导出'],
  EXPORT_RENDER_MISMATCH: ['排版结果和原文对不上', '这一稿的表格或脚注太多，先按章节拆开'],
  EXPORT_FORMAT: ['导出格式有问题', '选 Word 或 PDF'],
};

const BY_STATUS = {
  401: 'UNAUTHORIZED',
  402: 'PAYMENT_REQUIRED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMITED',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
  504: 'GATEWAY_TIMEOUT',
};

function codeOf(err) {
  if (!err) return null;
  const nested = err.data?.error;
  return (
    (nested && typeof nested.code === 'string' && nested.code)
    || (typeof err.code === 'string' && err.code)
    || BY_STATUS[Number(err.status || err.statusCode)]
    || null
  );
}

/**
 * @param {any} err  ApiError / NetworkError / Error
 * @returns {{title: string, advice: string, raw: string}}
 */
export function humanizeError(err) {
  const raw = (err && (err.message || String(err))) || '';
  if (err && err.name === 'NetworkError') {
    return { title: '网络断了', advice: '检查一下连接，点重试就接着走', raw };
  }
  const code = codeOf(err);
  const hit = code && BY_CODE[code];
  if (hit) return { title: hit[0], advice: hit[1], raw };
  if (/超时|timed? ?out/i.test(raw)) return { title: '等太久了', advice: '稿件已保存，回工作台再跑一次', raw };
  if (/fetch|network|failed to fetch/i.test(raw)) {
    return { title: '没连上服务', advice: '检查网络后重试', raw };
  }
  // 认不出来就照实说，但不加感叹号、不叠形容词
  return { title: '这次没成', advice: raw ? `${raw}。回工作台再试一次` : '回工作台再试一次', raw };
}

export default humanizeError;
