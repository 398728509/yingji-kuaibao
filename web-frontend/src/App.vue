<template>
  <div id="app-root">
    <router-view />
  </div>
</template>

<script setup>
import { onMounted, onUnmounted } from 'vue'
import { getWS, destroyWS } from '@/utils/websocket'

onMounted(() => {
  // 只有已登录才建 WebSocket，不然登录页也会一直重连报 token 无效
  if (localStorage.getItem('token')) {
    getWS()
  }
})
onUnmounted(() => { destroyWS() })
</script>
