<template>
  <div class="panel">
    <p>当前共享资料：{{ profile?.name ?? "未设置" }} / {{ profile?.role ?? "未设置" }}</p>
    <p>路由：浏览器 URL 同步（basename = {{ basename }}）</p>
    <div class="actions">
      <RouterLink class="primary-button" to="/about">打开关于页</RouterLink>
      <button class="secondary-button" type="button" @click="notifyHost">通知主应用</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { getGlobalData, publishEvent } from "micro-frontend";

type Profile = { name: string; role: string };

const profile = computed(() => getGlobalData<Profile>("demo.profile"));
const basename = __APP_BASENAME__;

function notifyHost() {
  publishEvent("demo.child-message", {
    text: "来自 Vue 子应用的问候",
    sentAt: new Date().toISOString(),
  });
}
</script>
