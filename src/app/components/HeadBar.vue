<template>
    <div class="app-head-title">
        <div class="app-head-title-menu">
            <!-- logo -->
            <img class="logo" src="../../assets/favicon.ico" alt="码界轩" @click.right="logoRightClickHandle">
            <!-- 菜单 -->
            <div class="app-head-title-menu-item" v-for="item in menu" :key="item.label" @click="item.click">
                <div class="app-head-title-menu-item-label">{{ item.label }}</div>
                <div class="app-head-title-menu-item-submenu" v-if="item.submenu">
                    <div class="app-head-title-menu-item-submenu-item" v-for="subItem in item.submenu"
                        :key="subItem.label" @click="subItem.click" v-shortkey.once="subItem.keyboard || []"
                        @shortkey="subItem.click">
                        <div class="app-head-title-menu-item-submenu-item-container">
                            <div class="app-head-title-menu-item-submenu-item-label">{{ subItem.label }}</div>
                            <div v-if="subItem.keyboard" class="app-head-title-menu-item-submenu-item-shortkey">{{
                                subItem.keyboard.join('+') }}</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <!-- 拖拽区域 -->
        <div class="app-head-title-drag"></div>
        <!-- 右侧操作区域 -->
        <div class="app-head-title-operate">
            <!-- 顶置 -->
            <div :class="['app-head-title-operate-item',isTop ? 'app-head-title-operate-item-top' : '']" @click="isAlawaysTopHandle">
                <svg width="20" height="20" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <g clip-path="url(#icon-39406767b4e0022c)">
                        <path
                            d="M10.6963 17.5042C13.3347 14.8657 16.4701 14.9387 19.8781 16.8076L32.62 9.74509L31.8989 4.78683L43.2126 16.1005L38.2656 15.3907L31.1918 28.1214C32.9752 31.7589 33.1337 34.6647 30.4953 37.3032C30.4953 37.3032 26.235 33.0429 22.7171 29.525L6.44305 41.5564L18.4382 25.2461C14.9202 21.7281 10.6963 17.5042 10.6963 17.5042Z"
                            fill="none" stroke="#67676c" stroke-width="3" stroke-linejoin="round" />
                    </g>
                    <defs>
                        <clipPath id="icon-39406767b4e0022c">
                            <rect width="48" height="48" fill="#67676c" />
                        </clipPath>
                    </defs>
                </svg>
            </div>
            <!-- 最小化 -->
            <div class="app-head-title-operate-item app-head-title-operate-item-minimize" @click="minimizeHandle">
                <svg width="20" height="20" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M10.5 24L38.5 24" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                </svg>
            </div>
            <!-- 最大化 -->
            <div class="app-head-title-operate-item" @click="maximizeHandle">
                <svg v-show="!showMaximize" width="20" height="20" viewBox="0 0 48 48" fill="none"
                    xmlns="http://www.w3.org/2000/svg">
                    <path d="M33 6H42V15" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                    <path d="M42 33V42H33" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                    <path d="M15 42H6V33" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                    <path d="M6 15V6H15" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                </svg>
                <svg v-show="showMaximize" width="20" height="20" viewBox="0 0 48 48" fill="none"
                    xmlns="http://www.w3.org/2000/svg">
                    <path d="M33 6V15H42" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                    <path d="M15 6V15H6" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                    <path d="M15 42V33H6" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                    <path d="M33 42V33H41.8995" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                </svg>
            </div>
            <!-- 关闭 -->
            <div class="app-head-title-operate-item app-head-title-operate-item-close" @click="closeHandle">
                <svg width="20" height="20" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M8 8L40 40" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                    <path d="M8 40L40 8" stroke="#67676c" stroke-width="4" stroke-linecap="round"
                        stroke-linejoin="round" />
                </svg>
            </div>
            <!--  -->
        </div>
    </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { type Menu } from '../../types/global';
import useFileStore from '../stores/file';

const fileStore = useFileStore();

const showMaximize = ref(false);
const isTop = ref(false);

/**
 * 码界轩logo右键点击事件
 */
function logoRightClickHandle(evet: MouseEvent){
        window.jxt.showContentMenu!({
        x: evet.clientX,
        y: evet.clientY,
        menus: [
            {
                label: '检查',
                click: () => {
                    if(import.meta.env.DEV){
                        window.electronAPI.windowOpenDevTools();
                    }
                }
            },

        ]
    });
}

const menu = ref<Menu[]>([
    {
        label: '文件',
        submenu: [
            {
                label: '新建文件',
                keyboard: ['ctrl', 'shift', 'meta', 'n'],
                click: () => {
                    console.log('新建文件');
                }
            },
            {
                label: '打开文件',
                keyboard: ['ctrl', 'o'],
                click: () => {
                    window.electronAPI.openFileSelector()
                        .then((res) => {
                            if (!res.canceled && res.filePaths.length > 0) {
                                fileStore.setCurrentRoot(res.filePaths[0], "file");
                            }
                        })
                }
            },
            {
                label: '打开文件夹',
                keyboard: ['ctrl', 'k'],
                click: () => {
                    window.electronAPI.openDirectorySelector()
                        .then((res) => {
                            if (!res.canceled && res.filePaths.length > 0) {
                                fileStore.setCurrentRoot(res.filePaths[0], "directory");
                            }
                        })
                }
            },
            {
                label: '保存',
                keyboard: ['ctrl', 's'],
                click: () => {
                    console.log('保存');
                }
            },
            {
                label: '保存为',
                keyboard: ['ctrl', 'shift', 's'],
                click: () => {
                    console.log('保存为');
                }
            }
        ]
    },
    {
        label: '设置',
        click: () => {
            window.electronAPI.windowOpenSettings();
        }

    }
]);

/**
 * 最小化窗口
 */
function minimizeHandle() {
    window.electronAPI.windowMinimize();
}

/**
 * 最大化窗口
 */
function maximizeHandle() {
    window.electronAPI.windowMaximize();
    showMaximize.value = !showMaximize.value;
}

/**
 * 关闭窗口
 */
function closeHandle() {
    window.electronAPI.windowClose();
}

/**
 * 置顶窗口
 */
function isAlawaysTopHandle(){
    isTop.value = !isTop.value;
    window.electronAPI.windowSetAlwaysOnTop(isTop.value);
}

onMounted(()=>{
    window.electronAPI.windowIsMaximized().then(res=>{
        showMaximize.value = res;
    });
    window.electronAPI.windowIsAlwaysOnTop().then(res=>{
        isTop.value = res;
    });
})
</script>

<style scoped>
.app-head-title-operate-item-top svg path{
    stroke: var(--jxt-main-color) !important;
    fill: var(--jxt-main-color) !important;
}

.app-head-title-operate-item-top svg{
    transform: rotate(-45deg);
}

.app-head-title-operate-item-close:hover svg path {
    fill: var(--jxt-ffffff-color) !important;
    stroke: var(--jxt-ffffff-color) !important;
}

.app-head-title-operate-item-close:hover {
    background-color: var(--jxt-danger-color) !important;
}

.app-head-title-operate-item:hover {
    background-color: var(--jxt-button-1-hover);
}

.app-head-title-operate-item svg path {
    stroke: var(--jxt-text-color-1);
}

.app-head-title-operate-item svg{
    transition: all 0.3s ease-in-out;
}

.app-head-title-operate-item {
    display: flex;
    align-items: center;
    justify-content: center;
    height: var(--jxt-head-bar-title-height);
    width: var(--jxt-head-bar-title-height);
    transition: all 0.3s ease-in-out;
    cursor: pointer;
}

.app-head-title-operate {
    display: flex;
    align-items: center;
    gap: 10px;
    -webkit-app-region: no-drag;
}

.app-head-title-drag {
    flex: 1;
    height: var(--jxt-head-bar-title-height);
    -webkit-app-region: drag;
    cursor: move;
}

.app-head-title-menu-item-submenu-item-shortkey {
    text-transform: capitalize;
    font-size: 0.8125rem;
}

.app-head-title-menu-item-submenu-item-container:hover {
    background-color: var(--jxt-main-color);
    color: var(--jxt-ffffff-color);
}

.app-head-title-menu-item-submenu-item-container {
    padding: 3px 15px;
    border-radius: 5px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.app-head-title-menu-item-submenu-item {
    font-size: 0.875rem;
    line-height: 1.5rem;
    padding: 0 5px;
    color: var(--jxt-text-color-1);
    cursor: pointer;
}

.app-head-title-menu-item-submenu {
    position: absolute;
    left: 0;
    top: 100%;
    transform: translateY(-1px);
    display: none;
    flex-direction: column;
    box-shadow: var(--jxt-box-shadow-2);
    background-color: var(--jxt-button-1-main);
    border-radius: 5px;
    min-width: 200px;
    width: max-content;
    padding: 5px 0;
    z-index: var(--jxt-z-index-888);
}

.app-head-title-menu-item:hover .app-head-title-menu-item-submenu {
    display: block;
    pointer-events: auto;
}

.app-head-title-menu-item:hover {
    background-color: var(--jxt-button-1-hover);
}

.app-head-title-menu-item {
    position: relative;
    font-size: 0.875rem;
    line-height: 1.5rem;
    padding: 0 10px;
    border-radius: 5px;
    color: var(--jxt-text-color-1);
    cursor: pointer;
}

.app-head-title-menu {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 100%;
}

.logo {
    width: 20px;
    height: 20px;
}

.app-head-title {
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
