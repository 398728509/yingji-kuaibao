<template>
  <div class="app-layout">
    <Sidebar />
    <div class="app-main">
      <div v-if="!report" class="loading">加载中...</div>
      <template v-else>
        <div class="top-bar">
          <div>
            <a :href="`/events/${event?.id}`" style="font-size:12px;color:var(--text-light);">返回事件</a>
            <h1 style="margin-top:4px;">快报编辑</h1>
            <div class="flex gap-8" style="margin-top:4px;">
              <span class="badge" :class="report.status === 'final' ? 'badge-final' : 'badge-draft'">
                {{ report.status === 'final' ? '已定稿' : '待审阅' }}
              </span>
              <span style="font-size:12px;color:var(--text-light);">第 {{ report.version }} 期</span>
              <span style="font-size:12px;color:var(--text-light);">生成于 {{ report.created_at }}</span>
            </div>
          </div>
          <div class="flex gap-8">
            <button class="btn" @click="toggleDiff">{{ showDiff ? '隐藏差异' : '显示差异对比' }}</button>
            <button class="btn" @click="exportWord"> 导出 Word</button>
            <button class="btn" @click="exportHtml"> 导出 HTML</button>
            <button v-if="report.status !== 'final'" class="btn btn-success" @click="finalizeReport">定稿</button>
          </div>
        </div>

        <div v-if="report.diff_notes" class="diff-banner"> {{ report.diff_notes }}</div>

        <div v-if="showDiff && prevReport" style="margin-bottom:16px;">
          <div class="card">
            <div class="card-title"> 与上版对比</div>
            <div style="font-size:13px;line-height:1.8;margin-bottom:12px;">
              <div><strong>本版 (第{{ report.version }}期)</strong> <span style="color:var(--text-light);margin-left:8px;">{{ report.created_at }}</span></div>
              <div style="height:1px;background:var(--border);margin:8px 0;"></div>
              <div><strong>上版 (第{{ prevReport.version }}期)</strong> <span style="color:var(--text-light);margin-left:8px;">{{ prevReport.created_at }}</span></div>
            </div>
            <div style="padding:12px;background:#f9f9f9;border-radius:6px;">
              <div style="font-size:13px;color:#666;margin-bottom:8px;">文本差异预览（新增/修改部分）：</div>
              <div style="font-size:13px;line-height:1.8;white-space:pre-wrap;">
                {{ diffText }}
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-title">
            <span>快报内容</span>
            <div style="font-size:12px;color:var(--text-light);">
              素材总量：{{ materials.length }}条
            </div>
          </div>

          <div v-if="narrativeParagraphs.length === 0 && !editingMode" class="empty">暂无可编辑的内容</div>

          <div v-if="!editingMode" class="narrative-review">
            <div class="nar-header">
              <h2>宿州支队值班信息快报</h2>
              <p class="nar-issue">（第{{ report.version }}期）</p>
              <h3>{{ event?.title || '' }}</h3>
              <hr class="nar-divider" />
            </div>
            <div v-if="report.summary" class="nar-summary"> {{ report.summary }}</div>
            <div v-for="(para, i) in narrativeParagraphs" :key="i" class="nar-paragraph">
              <p>{{ para }}</p>
            </div>
            <div style="margin-top:16px;">
              <button class="btn btn-sm btn-outline" @click="editingMode = true; editText = rawText">编辑全文</button>
            </div>
          </div>

          <div v-if="editingMode">
            <textarea class="form-textarea" v-model="editText" style="min-height:400px;font-size:14px;font-family:inherit;line-height:1.9;"></textarea>
            <div class="flex gap-8 mt-16" style="justify-content:flex-end;">
              <button class="btn" @click="editingMode = false; editText = ''">取消</button>
              <button class="btn btn-primary" @click="saveFullText">保存修改</button>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { reportAPI, eventAPI } from '@/utils/api'
import Sidebar from '@/components/Sidebar.vue'

const route = useRoute()
const report = ref(null)
const event = ref(null)
const prevReport = ref(null)
const materials = ref([])
const showDiff = ref(false)
const editingMode = ref(false)
const editText = ref('')

// 解析叙事段落式内容
const narrativeParagraphs = computed(() => {
  if (!report.value?.content) return []
  try {
    const data = JSON.parse(report.value.content)
    if (Array.isArray(data)) {
      // 旧版兼容
      return data.flatMap(s => s.items || [])
    }
    if (data.paragraphs) {
      return data.paragraphs
        .map(p => typeof p === 'string' ? p : p.text)
        .filter(t => {
          if (!t || !t.trim()) return false
          const trimmed = t.trim()
          if (trimmed === '宿州支队值班信息快报') return false
          if (trimmed.endsWith('）') && (trimmed.includes('第') || trimmed.includes('期'))) return false
          return true
        })
    }
    return []
  } catch {
    return []
  }
})

// 纯文本版本（用于编辑）
const rawText = computed(() => {
  return narrativeParagraphs.value.join('\n\n')
})

// 差异文本（简单对比）
const diffText = computed(() => {
  if (!prevReport.value?.content || !report.value?.content) return '（无差异数据）'
  try {
    const prev = JSON.parse(prevReport.value.content)
    const curr = JSON.parse(report.value.content)
    const prevParas = prev.paragraphs ? prev.paragraphs.map(p => p.text || p) : []
    const currParas = curr.paragraphs ? curr.paragraphs.map(p => p.text || p) : []
    
    // 简单识别新增加的内容
    const added = currParas.filter(p => !prevParas.includes(p))
    if (added.length === 0) return '（内容无变化）'
    return '新增内容：\n' + added.map(a => '▶ ' + a).join('\n\n')
  } catch {
    return '（差异数据解析失败）'
  }
})

async function loadData() {
  try {
    const [repRes, evtRes] = await Promise.all([
      reportAPI.get(route.params.reportId),
      eventAPI.get(route.params.id)
    ])
    report.value = repRes.data
    event.value = evtRes.data
    materials.value = report.value.materials || []

    if (report.value.version > 1) {
      reportAPI.listByEvent(route.params.id).then(res => {
        const prev = res.data.find(r => r.version === report.value.version - 1)
        if (prev) prevReport.value = prev
      }).catch(() => {})
    }
  } catch (e) {
    console.error('加载失败:', e)
  }
}

function toggleDiff() { showDiff.value = !showDiff.value }

function saveFullText() {
  try {
    const data = JSON.parse(report.value.content)
    const newParagraphs = editText.value
      .split('\n\n')
      .filter(p => p.trim())
      .map((p, i) => ({ index: i, text: p.trim() }))
    
    if (data.paragraphs) {
      data.paragraphs = newParagraphs
    } else if (Array.isArray(data)) {
      // 旧版兼容：转为新版格式
      report.value.content = JSON.stringify({
        version: 'narrative-v1',
        title: event.value?.title || '',
        location: '',
        paragraphs: newParagraphs,
        sourceIds: []
      })
      editingMode.value = false
      return
    }
    report.value.content = JSON.stringify(data)
    editingMode.value = false
  } catch (e) {
    alert('保存失败：' + e.message)
  }
}

async function finalizeReport() {
  const user = JSON.parse(localStorage.getItem('user') || '{}')
  await reportAPI.finalize(route.params.reportId, user.id || 'admin')
  report.value.status = 'final'
}

async function exportWord() {
  try {
    const token = localStorage.getItem('token')
    const baseUrl = window.location.origin
    const url = `${baseUrl}/api/reports/${route.params.reportId}/export/word`
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    })
    if (!res.ok) throw new Error('导出失败')
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = `值班信息快报_第${report.value.version}期.docx`
    a.click()
    URL.revokeObjectURL(blobUrl)
  } catch (e) {
    alert('导出 Word 失败: ' + e.message)
  }
}

function exportHtml() {
  const token = localStorage.getItem('token')
  const url = `${window.location.origin}/api/reports/${route.params.reportId}/export/html`
  window.open(url, '_blank')
}

onMounted(loadData)
</script>

<style scoped>
.narrative-review {
  padding: 20px;
  max-width: 750px;
  margin: 0 auto;
}
.nar-header {
  text-align: center;
  margin-bottom: 20px;
}
.nar-header h2 {
  font-size: 22px;
  color: #2B579A;
  letter-spacing: 2px;
  margin-bottom: 6px;
}
.nar-issue {
  font-size: 14px;
  color: #666;
  margin-bottom: 8px;
}
.nar-header h3 {
  font-size: 17px;
  color: #333;
  margin-bottom: 8px;
}
.nar-divider {
  border: none;
  border-top: 1px solid #ccc;
  margin: 12px 0;
}
.nar-summary {
  background: #f0f5ff;
  padding: 10px 16px;
  border-radius: 6px;
  margin-bottom: 16px;
  font-size: 14px;
  color: #2B579A;
  border-left: 3px solid #2B579A;
}
.nar-paragraph p {
  text-indent: 2em;
  font-size: 15px;
  line-height: 2;
  color: #333;
  margin-bottom: 4px;
}
</style>
