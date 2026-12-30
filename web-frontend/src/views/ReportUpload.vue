<template>
  <div class="upload-page">
    <div class="top-bar">
      <button class="btn btn-ghost back-btn" @click="$router.push('/admin')">返回管理</button>
      <h1> 上传快报文档</h1>
    </div>

    <div class="two-col">
      <div class="upload-card">
        <h2 class="card-section-title">上传新文档</h2>
        <div class="drop-zone"
          :class="{ 'drag-over': dragging }"
          @click="triggerFileInput"
          @dragenter.prevent="dragging = true"
          @dragover.prevent="dragging = true"
          @dragleave.prevent="dragging = false"
          @drop.prevent="onDrop">
          <div v-if="!selectedFile" class="drop-hint">
            <p>拖拽文件到此处，或点击选择文件</p>
            <p class="hint">支持 DOCX、PDF 格式</p>
          </div>
          <div v-else class="file-info">
            <div class="file-details">
              <p class="file-name">{{ selectedFile.name }}</p>
              <p class="file-size">{{ formatSize(selectedFile.size) }}</p>
            </div>
            <button class="btn btn-sm btn-ghost" @click="selectedFile = null">更换</button>
          </div>
          <input ref="fileInput" type="file" accept=".docx,.doc,.pdf" hidden @change="onFileSelect" />
        </div>

        <div class="form-group">
          <label>文件标题（选填，不填则用文件名）</label>
          <input v-model="title" type="text" placeholder="如：2026-06-21 化工厂火灾快报" class="input" />
        </div>

        <div class="form-group">
          <label>关联事件（选填）</label>
          <select v-model="eventId" class="input">
            <option value="">不关联事件</option>
            <option v-for="ev in events" :key="ev.id" :value="ev.id">{{ ev.title }}</option>
          </select>
        </div>

        <div class="actions">
          <button class="btn btn-primary btn-lg" :disabled="!selectedFile || uploading" @click="uploadFile">
            {{ uploading ? '上传中...' : '上传文档' }}
          </button>
        </div>

        <div v-if="uploadResult" class="upload-result" :class="{ success: uploadResult.success, error: !uploadResult.success }">
          <p>{{ uploadResult.message }}</p>
        </div>
      </div>

      <div class="manage-card">
        <div class="card-title">
          <h2> 已上传文档（{{ uploadedDocs.length }}）</h2>
          <button class="btn btn-sm" @click="loadUploadedDocs" :title="'刷新列表'">
             刷新
          </button>
        </div>

        <div v-if="uploadedDocs.length === 0" class="empty-state">
          <p>暂无已上传的文档</p>
        </div>

        <div v-else class="doc-list">
          <div v-for="doc in uploadedDocs" :key="doc.id" class="doc-item">
            <div class="doc-body">
              <div class="doc-title">{{ doc.title || doc.originalName }}</div>
              <div class="doc-meta">
                <span class="doc-name">{{ doc.originalName }}</span>
                <span class="doc-sep">|</span>
                <span>{{ formatSize(doc.size) }}</span>
                <span class="doc-sep">|</span>
                <span>{{ formatTime(doc.created_at) }}</span>
              </div>
              <div v-if="doc.eventId" class="doc-event">
                关联事件：{{ getEventTitle(doc.eventId) }}
              </div>
            </div>
            <div class="doc-actions">
              <a :href="doc.filePath" target="_blank" class="btn btn-sm btn-primary" title="下载">下载</a>
              <button class="btn btn-sm btn-danger" @click="deleteDoc(doc)" title="删除">删除</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '@/utils/api'

const fileInput = ref(null)
const selectedFile = ref(null)
const title = ref('')
const eventId = ref('')
const dragging = ref(false)
const uploading = ref(false)
const uploadResult = ref(null)
const events = ref([])
const uploadedDocs = ref([])
const eventMap = ref({})

function triggerFileInput() {
  fileInput.value?.click()
}

function onDrop(e) {
  dragging.value = false
  const files = e.dataTransfer.files
  if (files.length > 0) selectedFile.value = files[0]
}

function onFileSelect(e) {
  if (e.target.files.length > 0) selectedFile.value = e.target.files[0]
}

function formatSize(bytes) {
  if (!bytes) return '-'
  if (bytes < 1024) return bytes + 'B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + 'KB'
  return (bytes / (1024 * 1024)).toFixed(1) + 'MB'
}

function formatTime(t) {
  if (!t) return ''
  return t.substring(0, 19).replace('T', ' ')
}

function getEventTitle(eventId) {
  return eventMap.value[eventId] || eventId || '-'
}

async function uploadFile() {
  if (!selectedFile.value) return
  uploading.value = true
  uploadResult.value = null
  try {
    const form = new FormData()
    form.append('file', selectedFile.value)
    if (title.value) form.append('title', title.value)
    if (eventId.value) form.append('eventId', eventId.value)

    const res = await api.post('/reports/upload-doc', form, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    uploadResult.value = { success: true, message: ` "${res.data.originalName}" 上传成功！` }
    selectedFile.value = null
    title.value = ''
    eventId.value = ''
    loadUploadedDocs()
  } catch (err) {
    uploadResult.value = { success: false, message: ' 上传失败：' + (err.response?.data?.error || err.message) }
  } finally {
    uploading.value = false
  }
}

async function deleteDoc(doc) {
  if (!confirm(`确定要删除「${doc.title || doc.originalName}」吗？`)) return
  try {
    await api.delete(`/reports/upload-doc/${doc.id}`)
    loadUploadedDocs()
  } catch (err) {
    alert('删除失败：' + (err.response?.data?.error || err.message))
  }
}

async function loadEvents() {
  try {
    const res = await api.get('/events', { params: { status: 'active,archived' } })
    events.value = res.data || []
    // 组装事件名映射，供展示标题用
    const map = {}
    for (const ev of events.value) {
      map[ev.id] = ev.title
    }
    eventMap.value = map
  } catch {}
}

async function loadUploadedDocs() {
  try {
    const res = await api.get('/reports/uploaded-docs')
    uploadedDocs.value = res.data || []
  } catch {}
}

onMounted(() => {
  loadEvents()
  loadUploadedDocs()
})
</script>

<style scoped>
.upload-page {
  padding: 24px;
  max-width: 1200px;
  margin: 0 auto;
}
.top-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
}
.top-bar h1 {
  margin: 0;
  font-size: 22px;
}
.back-btn {
  font-size: 14px;
}
.two-col {
  display: grid;
  grid-template-columns: 420px 1fr;
  gap: 20px;
  align-items: start;
}
.upload-card {
  background: #fff;
  border-radius: 12px;
  padding: 24px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.06);
}
.card-section-title {
  font-size: 16px;
  margin: 0 0 16px;
  color: #1d2939;
}
.drop-zone {
  border: 2px dashed #d0d5dd;
  border-radius: 12px;
  padding: 36px 20px;
  text-align: center;
  cursor: pointer;
  transition: all 0.2s;
  background: #fafbfc;
  margin-bottom: 20px;
}
.drop-zone.drag-over {
  border-color: #2563eb;
  background: #eff6ff;
}
.drop-hint .upload-icon {
  font-size: 36px;
  display: block;
  margin-bottom: 6px;
}
.drop-hint p {
  margin: 4px 0;
  color: #475467;
  font-size: 14px;
}
.drop-hint .hint {
  font-size: 13px;
  color: #98a2b3;
}
.file-info {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: center;
}
.file-icon {
  font-size: 28px;
}
.file-details {
  text-align: left;
}
.file-name {
  font-weight: 600;
  margin: 0;
  color: #1d2939;
  font-size: 14px;
}
.file-size {
  font-size: 13px;
  color: #667085;
  margin: 2px 0 0;
}
.form-group {
  margin-bottom: 14px;
}
.form-group label {
  display: block;
  font-size: 13px;
  font-weight: 500;
  color: #344054;
  margin-bottom: 4px;
}
.input {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid #d0d5dd;
  border-radius: 8px;
  font-size: 14px;
  box-sizing: border-box;
  background: #fff;
  color: #1d2939;
}
.input:focus {
  outline: none;
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37,99,235,0.1);
}
.actions {
  margin-top: 20px;
  text-align: center;
}
.btn-lg {
  padding: 10px 28px;
  font-size: 15px;
}
.upload-result {
  margin-top: 14px;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 13px;
}
.upload-result.success {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
}
.upload-result.error {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}

/* 右侧：管理卡片 */
.manage-card {
  background: #fff;
  border-radius: 12px;
  padding: 24px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.06);
}
.card-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}
.card-title h2 {
  font-size: 16px;
  margin: 0;
  color: #1d2939;
}
.empty-state {
  text-align: center;
  padding: 48px 24px;
  color: #98a2b3;
}
.empty-icon {
  font-size: 40px;
  display: block;
  margin-bottom: 8px;
}
.doc-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 600px;
  overflow-y: auto;
}
.doc-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  background: #fafbfc;
  border-radius: 10px;
  border: 1px solid #eaecf0;
  transition: border-color 0.15s;
}
.doc-item:hover {
  border-color: #d0d5dd;
}
.doc-icon {
  font-size: 24px;
  flex-shrink: 0;
  margin-top: 2px;
}
.doc-body {
  flex: 1;
  min-width: 0;
}
.doc-title {
  font-weight: 600;
  font-size: 14px;
  color: #1d2939;
  margin-bottom: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-meta {
  font-size: 12px;
  color: #667085;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}
.doc-name {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-sep {
  color: #d0d5dd;
}
.doc-event {
  font-size: 12px;
  color: #2563eb;
  margin-top: 4px;
}
.doc-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}
</style>
