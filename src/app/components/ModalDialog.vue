<template>
    <Teleport to="#jxt-modal-container">
        <div class="jxt-modal-dialog" v-show="show">
            <div class="jxt-modal-dialog-content">
                <div class="jxt-modal-dialog-content-title">{{ title }}</div>
                <div class="jxt-modal-dialog-content-message">{{ message }}</div>
                <div class="jxt-modal-dialog-content-buttons">
                    <button class="jxt-button jxt-button-cancel" @click="cancelHandle">取消</button>
                    <button class="jxt-button jxt-button-confirm" @click="confirmHandle">确定</button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { ModalType } from '../../types/global';

const show = ref(false);
const title = ref('');
const message = ref('');
let confirm = ()=>{};
let cancel = ()=>{}

/**
 * 
 * @param options 
 */
function showModal(options: ModalType){
    title.value = options.title;
    message.value = options.message;
    confirm = options.confirm || (()=>{});
    cancel = options.cancel || (()=>{});
    show.value = true;
}

/**
 * 取消事件
 */
function cancelHandle() {
    cancel();
    show.value = false;
}

/**
 * 确定事件
 */
function confirmHandle() {
    confirm();
    show.value = false;
}

defineExpose({
    showModal
})

</script>

<style scoped>
.jxt-button-confirm:active {
    background-color: var(--jxt-button-2-active);
}

.jxt-button-confirm:hover {
    background-color: var(--jxt-button-2-hover);
}

.jxt-button-confirm {
    background-color: var(--jxt-button-2-main);
    border: 1px solid var(--jxt-button-2-main);
    color: var(--jxt-ffffff-color);
}

.jxt-button-cancel:active {
    background-color: var(--jxt-button-1-active);
}

.jxt-button-cancel:hover {
    background-color: var(--jxt-button-1-hover);
}

.jxt-button-cancel {
    background-color: var(--jxt-button-1-main);
    border: 1px solid var(--jxt-border-color-1);
}

.jxt-button {
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 5px;
    flex: 1;
    padding: 10px;
}

.jxt-modal-dialog-content-buttons {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    justify-content: space-around;
}

.jxt-modal-dialog-content-message {
    max-width: 100%;
    font-size: 1rem;
    padding: 1.125rem 0;
    line-height: 1.5rem;
    color: #7F7F7F;
    overflow-wrap: break-word;
}

.jxt-modal-dialog-content-title {
    font-size: 1.125rem;
}

.jxt-modal-dialog-content {
    position: absolute;
    top: 20%;
    left: 50%;
    transform: translateX(-50%);
    width: 320px;
    height: max-content;
    border-radius: 5px;
    padding: 1.5rem;
    background-color: var(--jxt-bg-color-card-1);
    display: flex;
    flex-direction: column;
    align-items: center;
}

.jxt-modal-dialog {
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background-color: var(--jxt-bg-mask);
    z-index: var(--jxt-z-index-999);
    transition: all 0.3s ease-in-out;
}
</style>