<template>
  <div class="home-files-container-list">
    <div
      :class="[
        'home-files-container-list-item',
        currentImagePath === item.path ? 'home-files-container-list-item-active' : '',
      ]"
      v-for="item in fileList"
      :key="item.fileName"
      :title="item.fileName"
      @click.right="(event) => fileRightClickHandle(event, item)"
    >
      <div class="home-files-container-list-item-icon">
        <FileIcon :ext="item.ext" />
      </div>
      <div class="home-files-container-list-item-name">{{ item.fileName }}</div>
    </div>
    <div class="no-file" v-if="fileList.length === 0">暂无文件</div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { FileType } from '../../types/global';
import FileIcon from './FileIcon.vue';

/**
 * 文件列表
 */
const fileList = ref<FileType[]>([]);
// 当前打开的图片路径
const currentImagePath = ref('');

/**
 * 文件右键点击
 */
function fileRightClickHandle(evet: MouseEvent, file: FileType) {
  window.jxt.showContentMenu!({
    x: evet.clientX,
    y: evet.clientY,
    menus: [
      {
        label: '复制',
        keyboard: ['ctrl', 'c'],
        click: () => {},
      },
      {
        label: '剪切',
        keyboard: ['ctrl', 'x'],
        click: () => {},
      },
      {
        label: '复制路径',
        keyboard: ['ctrl', 'alt', 'c'],
        click: () => {},
      },
      {
        label: '重命名',
        keyboard: ['f2'],
        click: () => {},
      },
      {
        label: '打开文件资源管理器',
        keyboard: ['ctrl', 'alt', 'r'],
        click: () => {
          window.electronAPI.showItemInFolder(file.path);
        },
      },
      {
        label: '删除',
        keyboard: ['del'],
        click: () => {},
      },
    ],
  });
}
</script>

<style scoped>
.no-file{
  width: 100%;
  text-align: center;
  padding: 5px 10px;
  font-size: 0.875rem;
  color: var(--jxt-text-color-5);
}

.home-files-container-list-item-name {
  flex: 1;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  margin-left: 0.5rem;
}

.home-files-container-list-item-icon {
  display: flex;
  align-items: center;
  justify-content: center;
}

.home-files-container-list-item-active {
  background-color: var(--jxt-button-1-hover);
}

.home-files-container-list-item:hover {
  background-color: var(--jxt-button-1-hover);
}

.home-files-container-list-item {
  display: flex;
  align-items: center;
  padding: 5px 10px;
  font-size: 0.875rem;
  cursor: pointer;
}

.home-files-container-list {
  width: 100%;
  display: flex;
  flex-direction: column;
  height: calc(100vh - var(--jxt-head-bar-title-height) - 40px);
  overflow-y: auto;
  overflow-x: hidden;
}
</style>
