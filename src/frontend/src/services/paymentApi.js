import { api } from './api.js';

export const paymentApi = {
  // 价格目录属公开信息（GET /api/v1/payment/packages 无鉴权），
  // 用于让 Pricing / About 两页共用后端权威价格。
  getPackages: () => api.get('/api/v1/payment/packages'),
  /* 定价页与付费墙都按这个入口取目录 + payment_enabled；旧代码里两种叫法都出现过 */
  listPackages: () => api.get('/api/v1/payment/packages'),
  createOrder: (productId, paymentMethod) =>
    api.post('/api/v1/payment/orders', { product_id: productId, payment_method: paymentMethod }),
  getOrderStatus: (orderNo) =>
    api.get(`/api/v1/payment/orders/${orderNo}/status`),
  confirmPayment: (orderNo, proofFile) => {
    const formData = new FormData();
    formData.append('order_no', orderNo);
    if (proofFile) formData.append('payment_proof', proofFile);
    return api.upload('/api/v1/payment/confirm', formData);
  },
  getAdminPending: () => api.get('/api/v1/payment/admin/pending'),
  approveOrder: (orderNo) => api.post(`/api/v1/payment/admin/${orderNo}/approve`),
  rejectOrder: (orderNo) => api.post(`/api/v1/payment/admin/${orderNo}/reject`),
};
