<template>
  <div class="app-layout">
    <Sidebar />
    <div class="app-main" style="overflow-y:auto;">
      <div v-if="!event" class="loading">加载中...</div>
      <template v-else>

        <div class="top-bar">
          <div>
            <a href="/events" style="font-size:12px;color:var(--text-light);">← 返回事件列表</a>
            <h1 style="margin-top:4px;">{{ event.title }}</h1>
            <div class="flex gap-8" style="margin-top:4px;">
              <span class="badge badge-active">{{ event.status === 'active' ? '进行中' : '已关闭' }}</span>
              <span style="font-size:12px;color:var(--text-light);">{{ event.location }}</span>
              <span style="font-size:12px;color:var(--text-light);">{{ event.created_at }}</span>
            </div>
          </div>
          <div class="flex gap-8">
            <button class="btn" @click="viewReports">快报列表</button>
            <button v-if="event.status === 'active'" class="btn btn-primary" @click="manualGenerate" :disabled="generating">{{ generating ? '生成中...' : '手动生成快报' }}</button>
            <button v-if="event.status === 'active'" class="btn btn-danger" @click="closeEvent">关闭事件</button>
          </div>
        </div>

        <div v-if="latestReport" class="card" style="margin-bottom:16px;">
          <div class="card-title" style="border-bottom:1px solid var(--border);padding-bottom:12px;">
            <div class="flex gap-8" style="align-items:center;">
              <span style="font-weight:600;font-size:15px;">最新快报预览</span>
              <span class="v current" style="font-size:11px;padding:0 8px;height:20px;line-height:20px;">第{{ latestReport.version }}期</span>
              <span style="font-size:12px;color:var(--text-light);">{{ formatTime(latestReport.created_at) }}</span>
              <span :class="['badge', latestReport.status === 'final' ? 'badge-final' : 'badge-draft']">{{ latestReport.status === 'final' ? '已定稿' : '待审阅' }}</span>
            </div>
            <div class="flex gap-8">
              <button class="btn btn-sm btn-outline" @click="$router.push('/events/'+event.id+'/reports')">全部快报</button>
              <button class="btn btn-sm btn-primary" @click="$router.push('/events/'+event.id+'/review/'+latestReport.id)">审阅编辑</button>
            </div>
          </div>
          <div v-if="latestReport.diff_notes" style="background:#fff7e6;padding:8px 12px;margin:12px -16px 0;border-top:1px solid #ffd591;border-bottom:1px solid #ffd591;font-size:13px;color:#d46b08;">{{ latestReport.diff_notes }}</div>
          <div style="margin-top:16px;">
            <div v-if="latestReport.summary" class="report-summary-banner">{{ latestReport.summary }}</div>
            <div class="narrative-preview">
              <h2 class="narrative-title">宿州支队值班信息快报</h2>
              <p class="narrative-issue">（第{{ latestReport.version }}期）</p>
              <h3 class="narrative-subtitle">{{ event.title }}</h3>
              <hr class="narrative-divider" />
              <div v-for="(para, i) in narrativeParagraphs" :key="i" class="narrative-para">
                <p>{{ para }}</p>
              </div>
            </div>
          </div>
        </div>

        <div v-else class="card" style="margin-bottom:16px;text-align:center;padding:32px;">
          <div style="font-size:40px;margin-bottom:12px;"></div>
          <div style="font-size:16px;color:var(--text-light);margin-bottom:8px;">暂无快报</div>
          <div style="font-size:13px;color:var(--text-light);">点击上方"手动生成快报"按钮创建第一份快报</div>
        </div>

        <div class="card">
          <div class="card-title">
            <span>现场素材（{{ materials.length }}条）</span>
            <span class="flex gap-8">
              <button :class="['btn btn-sm', { 'btn-primary': mFilter === 'all' }]" @click="mFilter='all'">全部</button>
              <button :class="['btn btn-sm', { 'btn-primary': mFilter === 'text' }]" @click="mFilter='text'">文字</button>
              <button :class="['btn btn-sm', { 'btn-primary': mFilter === 'photo' }]" @click="mFilter='photo'">照片</button>
              <button :class="['btn btn-sm', { 'btn-primary': mFilter === 'video' }]" @click="mFilter='video'">视频</button>
            </span>
          </div>
          <div v-if="filteredMaterials.length === 0" class="empty">暂无素材</div>
          <div class="materials-grid">
            <div v-for="m in groupedMaterials.photos" :key="m.id" class="material-photo-item">
              <img :src="m.file_path.startsWith('/') ? m.file_path : '/' + m.file_path" class="material-thumb" @click="previewImg = m.file_path.startsWith('/') ? m.file_path : '/' + m.file_path" @error="onImgError($event)" />
              <span class="meta">{{ m.user_name }}</span>
            </div>
          </div>
          <div class="materials-grid">
            <div v-for="m in groupedMaterials.videos" :key="m.id" class="material-video-item">
              <video :src="m.file_path.startsWith('/') ? m.file_path : '/' + m.file_path" class="material-video" controls preload="metadata" @error="onImgError($event)">
                您的浏览器不支持视频播放
              </video>
              <span class="meta">{{ m.user_name }}</span>
            </div>
          </div>
          <div v-for="m in groupedMaterials.texts" :key="m.id" class="material-item">
            <div :class="['material-icon']" :style="{ background: m.type === 'text' ? '#ffe9e6' : '#e6eef5' }">{{ m.type === 'text' ? '文' : '音' }}</div>
            <div class="material-content">
              <div class="preview">{{ m.content || m.voice_text || '(文件)' }}</div>
              <div class="meta">{{ m.user_name }} · {{ formatTime(m.created_at) }}</div>
            </div>
          </div>
        </div>

      </template>
    </div>
  </div>
  <div v-if="previewImg" class="preview-overlay" @click="previewImg=null">
    <span class="preview-close" @click="previewImg=null">&times;</span>
    <img :src="previewImg" class="preview-image" @click.stop />
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { eventAPI, materialAPI, reportAPI } from '@/utils/api'
import Sidebar from '@/components/Sidebar.vue'

const route = useRoute()
const router = useRouter()
const event = ref(null)
const materials = ref([])
const latestReport = ref(null)
const generating = ref(false)
const mFilter = ref('all')
const previewImg = ref(null)

const filteredMaterials = computed(() => {
  if (mFilter.value === 'all') return materials.value
  return materials.value.filter(m => m.type === mFilter.value)
})

const groupedMaterials = computed(() => {
  const f = filteredMaterials.value
  const photos = []
  const videos = []
  const texts = []
  for (const m of f) {
    if (m.type === 'photo' && m.file_path) photos.push(m)
    else if (m.type === 'video' && m.file_path) videos.push(m)
    else texts.push(m)
  }
  return { photos, videos, texts }
})

// 解析叙事段落式内容
const narrativeParagraphs = computed(() => {
  if (!latestReport.value?.content) return []
  try {
    const data = JSON.parse(latestReport.value.content)
    if (Array.isArray(data)) {
      // 旧版7板块格式降级：拍平成段落
      return data.flatMap(s => s.items || [])
    }
    if (data.paragraphs) {
      return data.paragraphs
        .map(p => typeof p === 'string' ? p : p.text)
        .filter(t => {
          if (!t || !t.trim()) return false
          const trimmed = t.trim()
          // 过滤掉标题行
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

function onImgError(e) { e.target.style.display = 'none' }

function formatTime(t) {
  if (!t) return ''
  const d = new Date(t)
  if (isNaN(d.getTime())) return t
  const pad = n => String(n).padStart(2,'0')
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())
}

async function loadData() {
  const [eventRes, matsRes, reportRes] = await Promise.all([
    eventAPI.get(route.params.id),
    materialAPI.listByEvent(route.params.id),
    reportAPI.getLatest(route.params.id)
  ])
  event.value = eventRes.data
  materials.value = matsRes.data
  latestReport.value = reportRes.data
}

async function manualGenerate() {
  generating.value = true
  try { await reportAPI.generate(route.params.id); await loadData() } finally { generating.value = false }
}

function viewReports() { router.push('/events/'+route.params.id+'/reports') }

async function closeEvent() {
  if (!confirm('确认关闭事件？')) return
  await eventAPI.close(route.params.id)
  loadData()
}

onMounted(loadData)
</script>

<style scoped>
.materials-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
}
.material-photo-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.material-video-item {
  position: relative;
  border-radius: 8px;
  overflow: hidden;
  background: #000;
  cursor: pointer;
}
.material-video {
  width: 100%;
  height: 180px;
  object-fit: cover;
  display: block;
}
.material-video-item .meta,
.material-photo-item .meta {
  font-size: 10px;
  color: #999;
  white-space: nowrap;
}
.material-thumb {
  width: 100px;
  height: 75px;
  object-fit: cover;
  border-radius: 6px;
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
  border: 1px solid #f0f0f0;
  display: block;
}
.material-thumb:hover {
  transform: scale(1.08);
  box-shadow: 0 2px 8px rgba(0,0,0,0.15);
}
.preview-overlay {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  cursor: pointer;
}
.preview-overlay .preview-image {
  max-width: min(800px, 85vw);
  max-height: min(600px, 80vh);
  object-fit: contain;
  border-radius: 8px;
  box-shadow: 0 4px 24px rgba(0,0,0,0.3);
  cursor: default;
}
.preview-overlay .preview-close {
  position: fixed;
  top: 20px;
  right: 30px;
  font-size: 36px;
  color: #fff;
  cursor: pointer;
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0,0,0,0.4);
  border-radius: 50%;
  transition: background 0.2s;
}
.preview-overlay .preview-close:hover {
  background: rgba(0,0,0,0.7);
}

/* 叙事段落式样式 */
.report-summary-banner {
  background: #f0f5ff;
  padding: 10px 16px;
  border-radius: 8px;
  margin-bottom: 16px;
  font-size: 14px;
  color: #2B579A;
  border-left: 3px solid #2B579A;
}
.narrative-preview {
  background: #fafafa;
  border: 1px solid #e8e8e8;
  border-radius: 8px;
  padding: 24px 28px;
  max-width: 750px;
  margin: 0 auto;
}
.narrative-title {
  text-align: center;
  font-size: 20px;
  color: #2B579A;
  font-weight: 700;
  margin-bottom: 6px;
}
.narrative-issue {
  text-align: center;
  font-size: 14px;
  color: #666;
  margin-bottom: 10px;
}
.narrative-subtitle {
  text-align: center;
  font-size: 16px;
  color: #333;
  margin-bottom: 12px;
  font-weight: 600;
}
.narrative-divider {
  border: none;
  border-top: 1px solid #ccc;
  margin: 12px 0 16px;
}
.narrative-para p {
  text-indent: 2em;
  font-size: 14px;
  line-height: 1.9;
  color: #333;
  margin-bottom: 6px;
}
</style>
