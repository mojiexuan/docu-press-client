<template>
    <HeadBar/>
    <div class="app">
        <RouterView />
    </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import HeadBar from './components/HeadBar.vue';
import { RouterView } from 'vue-router';
import useFileStore from './stores/file';
import {  RootType } from '../types/global';

/**
 * 监听主线程的弹窗消息
 */
window.electronAPI.showModalHandle((data)=>{
    window.jxt.showModal!({
        title:data.data.title,
        message:data.data.message,
        confirm:()=>{
            if(data.type === "show-modal" && data.data.url){
                window.electronAPI.webOpenUrl(data.data.url);
            }
        }
    });
});

onMounted(()=>{
    const root = localStorage.getItem('root');
    if(root){
        const rootData = JSON.parse(root) as RootType;
        useFileStore().setCurrentRoot(rootData.path,rootData.type);
    }
});
</script>

<style scoped>
.app {
    height: calc(100vh - var(--jxt-head-bar-title-height));
    width: 100vw;
    display: flex;
    align-items: flex-start;
}
</style>