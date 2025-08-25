<template>
    <HeadBar />
    <div class="app">
        <div class="app-nav">
            <RouterLink class="app-nav-item" active-class="app-nav-item-active" to="/common">通用设置</RouterLink>
            <RouterLink class="app-nav-item" active-class="app-nav-item-active" to="/about">关于</RouterLink>
        </div>
        <div class="app-view">
            <RouterView />
        </div>
    </div>
</template>

<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router';
import HeadBar from './components/HeadBar.vue';
</script>

<style scoped>
.app-view {
    width: calc(100vw - 180px);
    height: calc(100vh - var(--jxt-head-bar-title-height));
    padding: 0 5%;
    overflow-y: auto;
    overflow-x: hidden;
}

.app-nav-item-active{
    background-color: var(--jxt-main-color);
    color: var(--jxt-ffffff-color);
}

.app-nav-item:hover {
    background-color: var(--jxt-main-color);
    color: var(--jxt-ffffff-color);
}

.app-nav-item {
    width: 100%;
    font-size: 1rem;
    line-height: 1.5rem;
    padding: 4px 0;
    display: flex;
    justify-content: center;
    border-radius: 4px;
    cursor: pointer;
}

.app-nav {
    width: 180px;
    height: calc(100vh - var(--jxt-head-bar-title-height));
    overflow-y: auto;
    overflow-x: hidden;
    border-right: 1px solid var(--jxt-border-color-1);
    color: var(--jxt-text-color-1);
    padding: 5px;
}

.app {
    height: calc(100vh - var(--jxt-head-bar-title-height));
    width: 100vw;
    display: flex;
    align-items: flex-start;
}
</style>
