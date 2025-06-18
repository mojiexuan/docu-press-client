<template>
    <div class="settings-head-title">
        <div class="settings-head-title-menu">
            <img class="logo" src="../../assets/favicon.ico" alt="">
            <span class="title">设置</span>
        </div>
        <div class="settings-head-title-drag"></div>
        <div class="settings-head-title-operate">
            <div class="settings-head-title-operate-item settings-head-title-operate-item-close" @click="closeHandle">
                <svg width="20" height="20" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M8 8L40 40" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                    <path d="M8 40L40 8" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                </svg>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">

/**
 * 关闭窗口
 */
function closeHandle() {
    window.electronAPI.windowCloseSettings();
}

</script>

<style scoped>

.settings-head-title-operate-item-close:hover svg path {
    fill: var(--jxt-ffffff-color) !important;
    stroke: var(--jxt-ffffff-color) !important;
}

.settings-head-title-operate-item-close:hover {
    background-color: var(--jxt-danger-color) !important;
}

.settings-head-title-operate-item:hover {
    background-color: var(--jxt-button-1-hover);
}

.settings-head-title-operate-item svg path {
    stroke: var(--jxt-text-color-1);
}

.settings-head-title-operate-item {
    display: flex;
    align-items: center;
    justify-content: center;
    height: var(--jxt-head-bar-title-height);
    width: var(--jxt-head-bar-title-height);
    transition: all 0.3s ease-in-out;
    cursor: pointer;
}

.settings-head-title-operate{
        display: flex;
    align-items: center;
    gap: 10px;
    -webkit-app-region: no-drag;
}

.settings-head-title-drag{
    flex: 1;
    height: var(--jxt-head-bar-title-height);
    -webkit-app-region: drag;
    cursor: move;
}

.settings-head-title-menu{
    display: flex;
    align-items: center;
    gap: 5px;
    height: 100%;
}

.title{
    font-size: 0.875rem;
    padding-left: 10px;
}

.logo {
    width: 20px;
    height: 20px;
}

.settings-head-title {
    height: var(--jxt-head-bar-title-height);
    width: 100vw;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid var(--jxt-border-color-1);
    padding-left: 10px;
    user-select: none;
}
</style>