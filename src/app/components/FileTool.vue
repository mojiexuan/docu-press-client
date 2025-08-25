<template>
  <div class="home-files-tool">
    <button class="home-files-tool-item" alias-title="新建文件">
      <svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M40 23V14L31 4H10C8.89543 4 8 4.89543 8 6V42C8 43.1046 8.89543 44 10 44H22" stroke="#586069" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M33 29V43" stroke="#586069" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M26 36H33H40" stroke="#586069" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 4V14H40" stroke="#586069" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <button class="home-files-tool-item" alias-title="新建文件夹">
      <svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 8C5 6.89543 5.89543 6 7 6H19L24 12H41C42.1046 12 43 12.8954 43 14V40C43 41.1046 42.1046 42 41 42H7C5.89543 42 5 41.1046 5 40V8Z" fill="none" stroke="#586069" stroke-width="4" stroke-linejoin="round"/><path d="M18 27H30" stroke="#586069" stroke-width="4" stroke-linecap="round"/><path d="M24 21L24 33" stroke="#586069" stroke-width="4" stroke-linecap="round"/></svg>
    </button>
  </div>
</template>

<script setup lang="ts"></script>

<style scoped>
.home-files-tool-item:hover svg path {
  stroke: var(--jxt-main-color);
}

.home-files-tool-item::before {
  position: absolute;
  top: auto;
  right: 50%;
  bottom: -5px;
  margin-right: -5px;
  z-index: 1000001;
  display: none;
  width: 0;
  height: 0;
  color: #3b3e43;
  pointer-events: none;
  content: '';
  border: 5px solid transparent;
  border-bottom-color: #3b3e43;
  opacity: 0;
  display: none;
  text-decoration: none;
  animation-name: tooltip-appear;
  animation-duration: 0.15s;
  animation-fill-mode: forwards;
  animation-timing-function: ease-in;
}

.home-files-tool-item::after {
  position: absolute;
  top: 100%;
  right: 50%;
  margin-top: 5px;
  transform: translateX(50%);
  content: attr(alias-title);
  padding: 5px 8px;
  font-size: 11px;
  font-weight: normal;
  color: #fff;
  text-align: center;
  background: #3b3e43;
  border-radius: 3px;
  line-height: 16px;
  opacity: 0;
  z-index: 1000000;
  display: none;
  text-decoration: none;
  animation-name: tooltip-appear;
  animation-duration: 0.15s;
  animation-fill-mode: forwards;
  animation-timing-function: ease-in;
  white-space: nowrap;
}

.home-files-tool-item:hover::after {
  opacity: 1;
  display: inline-block;
}

.home-files-tool-item:hover::before {
  opacity: 1;
  display: inline-block;
}

.home-files-tool-item svg{
  width: 15px;
  height: 15px;
}

.home-files-tool-item {
  position: relative;
  padding: 10px 5px;
  height: 35px;
}

.home-files-tool {
  width: 100%;
  border-bottom: 1px solid var(--jxt-border-color-1);
  padding: 0 16px;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
