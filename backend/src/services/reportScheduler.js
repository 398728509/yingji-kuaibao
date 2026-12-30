const EventModel = require('../models/Event');
const { generateReport } = require('./reportGenerator');
const { broadcast } = require('../websocket');

// 每个事件的去抖定时器，防止素材连发时被反复触发
const debounceTimers = new Map();
const DEBOUNCE_MS = 30000;

function triggerGenerate(eventId) {
  // 同一事件重复触发时，重置计时
  if (debounceTimers.has(eventId)) {
    clearTimeout(debounceTimers.get(eventId));
  }

  // 事件不活跃就不排队了
  const event = EventModel.getById(eventId);
  if (!event || event.status !== 'active') return;

  const timer = setTimeout(async () => {
    debounceTimers.delete(eventId);
    try {
      const report = await generateReport(eventId);
      console.log(`新素材触发快报生成 - 事件 ${eventId} v${report.version}`);
      broadcast({
        type: 'cycle_report',
        eventId,
        reportId: report.id,
        version: report.version,
        summary: report.summary,
        diffNotes: report.diff_notes,
        generatedAt: report.created_at
      });
    } catch (err) {
      console.error(`快报生成失败(事件 ${eventId}):`, err.message);
    }
  }, DEBOUNCE_MS);

  debounceTimers.set(eventId, timer);
  console.log(`新素材上报，30秒后生成快报 - 事件 ${eventId}`);
}

function cancelPendingGenerate(eventId) {
  if (debounceTimers.has(eventId)) {
    clearTimeout(debounceTimers.get(eventId));
    debounceTimers.delete(eventId);
    console.log(`已取消事件 ${eventId} 的待生成快报`);
  }
}

function cancelAllPending() {
  for (const [, timer] of debounceTimers) clearTimeout(timer);
  debounceTimers.clear();
  console.log('已取消所有待生成快报');
}

// 现在是素材触发模式，不再轮询
function initCycles() {
  const events = EventModel.getActiveEvents();
  console.log(`已切换到素材触发模式（${events.length} 个活跃事件），新素材上报后30秒自动生成快报`);
  console.log('已移除定时轮询模式');
}

module.exports = {
  triggerGenerate,
  cancelPendingGenerate,
  cancelAllPending,
  initCycles
};
