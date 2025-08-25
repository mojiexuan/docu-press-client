<template>
  <div class="common-view">
    <h4>文件管理</h4>
    <div class="common-view-row">
      <div class="common-view-row-left">
        <div class="common-view-row-title">存储路径</div>
        <div class="common-view-row-content text-overflow-ellipsis-1">C:\Users\ChenJiaBao\Documents\DocuPressC:\Users\ChenJiaBao\Documents\DocuPress</div>
      </div>
      <DpButton size="small">选择路径</DpButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import DpButton from '../components/DpButton.vue';
</script>

<style scoped>
.common-view{
  width: calc(90vw - 180px);
}

h4 {
  padding: 25px 0 15px 0;
}

.common-view-row {
  width: 100%;
  max-width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.common-view-row-left{
  flex: 1;
  display: flex;
  align-items: center;
  gap: 16px;

}

.common-view-row-content {
  width: 300px;
  color: #71717a;
  font-size: 14px;
}
</style>
