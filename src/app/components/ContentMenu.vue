<template>
    <Teleport to="#jxt-content-menu-container">
        <div class="content-menu" @click.stop v-show="showMenu" :style="{ left: left + 'px', top: top + 'px' }">
            <div class="content-menu-item" v-for="menuItem in menuList" :key="menuItem.label" @click="menuItem.click"
                v-shortkey.once="showMenu ? menuItem.keyboard || [] : []" @shortkey="menuItem.click">
                <div class="content-menu-item-container">
                    <div class="content-menu-item-label">{{ menuItem.label }}</div>
                    <div v-if="menuItem.keyboard" class="content-menu-item-shortkey">{{ menuItem.keyboard.join('+') }}
                    </div>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { ContentMenuOptionType, Menu } from '../../types/global';

const showMenu = ref(false);
const left = ref(0);
const top = ref(0);
const menuList = ref<Menu[]>([]);

/**
 * 显示内容菜单
 */
function showContentMenu(option: ContentMenuOptionType) {
    showMenu.value = true;
    left.value = option.x;
    top.value = option.y;
    menuList.value = option.menus;
}

/**
 * 隐藏内容菜单
 */
function hideContentMenu() {
    showMenu.value = false;
}

defineExpose({
    showContentMenu
});

onMounted(() => {
    // 监听点击事件
    window.addEventListener('click', hideContentMenu,true);
});

onUnmounted(() => {
    // 移除点击事件
    window.removeEventListener('click', hideContentMenu,true);
});

</script>

<style scoped>
.content-menu-item-shortkey {
    text-transform: capitalize;
    font-size: 0.8125rem;
}

.content-menu-item-container:hover {
    background-color: var(--jxt-main-color);
    color: var(--jxt-ffffff-color);
}

.content-menu-item-container {
    padding: 3px 15px;
    border-radius: 5px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.content-menu-item {
    font-size: 0.875rem;
    line-height: 1.5rem;
    padding: 0 5px;
    color: var(--jxt-text-color-1);
    cursor: pointer;
}

.content-menu {
    position: fixed;
    box-shadow: var(--jxt-box-shadow-2);
    background-color: var(--jxt-button-1-main);
    border-radius: 5px;
    min-width: 200px;
    width: max-content;
    padding: 5px 0;
    z-index: var(--jxt-z-index-777);
    user-select: none;
}
</style>