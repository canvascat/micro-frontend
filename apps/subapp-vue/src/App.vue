<template>
  <section class="subapp-shell" aria-labelledby="vue-title">
    <header class="subapp-header">
      <div>
        <p class="eyebrow">SUBAPP VUE</p>
        <h2 id="vue-title">Vue 工作台</h2>
      </div>
      <nav class="subnav" aria-label="Vue 子应用导航">
        <RouterLink to="/" exact-active-class="active">概览</RouterLink>
        <RouterLink to="/about" active-class="active">关于</RouterLink>
      </nav>
    </header>
    <RouterView />
  </section>
</template>

<script setup lang="ts"></script>
