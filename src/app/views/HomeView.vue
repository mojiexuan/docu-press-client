<template>
  <div class="home">
    <!-- 文件列表容器 -->
    <div class="home-files-container">
      <!-- 文件工具 -->
      <FileTool />
      <!-- 文件列表 -->
      <FileList />
    </div>
    <!-- 编辑区域 -->
    <div class="home-content-container">
      <EditArea :md="currentFileContent" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import EditArea from '../components/edit/EditArea.vue';
import FileList from '../components/FileList.vue';
import FileTool from '../components/FileTool.vue';

// 当前文件内容
const currentFileContent = ref('');

/**
 * 打开目录
 * @param root 目录路径
 */
function openDirectory(root: string) {
  window.electronAPI.readDirectory(root).then((res) => {
    console.log(res);
  });
}

/**
 * 打开文件
 * @param root 文件路径
 */
function openFile(root: string) {
  window.electronAPI
    .getFileStat(root)
    .then((res) => {
      fileList.value = [];
      fileList.value.push({
        name: res.name,
        path: root,
        ext: res.ext,
        fileName: res.fileName,
        type: 'file',
      });
    })
    .catch(() => {
      window.jxt.showModal!({
        title: '错误',
        message: '获取文件失败',
      });
    });
  window.electronAPI
    .readFile(root, 'utf8')
    .then((res) => {
      currentFileContent.value = res;
      currentImagePath.value = root;
    })
    .catch(() => {
      window.jxt.showModal!({
        title: '错误',
        message: '打开文件失败',
      });
    });
}

/**
 * 打开文件或文件夹
 * @param root 文件路径
 * @param type 文件类型
 */
function open(root: string, type: 'file' | 'directory') {
  if (type === 'file') {
    openFile(root);
  } else {
    openDirectory(root);
  }
}
</script>

<style scoped>
.home-content-container {
  min-width: 80%;
  width: calc(100vw - 240px);
  height: calc(100vh - var(--jxt-head-bar-title-height));
  overflow-y: auto;
  overflow-x: hidden;
}

.home-files-container {
  width: 20%;
  max-width: 240px;
  height: calc(100vh - var(--jxt-head-bar-title-height));
  border-right: 1px solid var(--jxt-border-color-1);
  user-select: none;
}

.home {
  display: flex;
  align-items: flex-start;
  width: 100vw;
  height: calc(100vh - var(--jxt-head-bar-title-height));
}
</style>
