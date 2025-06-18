<template>
    <div class="home">
        <div class="home-files-container">
            <div class="home-files-container-list">
                <div :class="['home-files-container-list-item', currentImagePath === item.path ? 'home-files-container-list-item-active' : '']"
                    v-for="item in fileList" :key="item.fileName" :title="item.fileName"
                    @click.right="(event)=>fileRightClickHandle(event,item)">
                    <div class="home-files-container-list-item-icon">
                        <FileIcon :ext="item.ext" />
                    </div>
                    <div class="home-files-container-list-item-name">{{ item.fileName }}</div>
                </div>
            </div>
        </div>
        <div class="home-content-container">
            <div class="cell" v-for="item in cellList" :key="item.md" tabindex="0">
                <div class="cell-md" contenteditable @focusout="(event) => { cellFouseOut(event, item) }"
                    v-shortkey="['shift', 'enter']" @shortkey="keyboardShiftEnter">{{ item.md
                    }}
                </div>
                <div class="cell-html" v-html="item.html"></div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { onMounted, watch, ref } from 'vue';
import useFileStore from '../stores/file';
import { FileType, CellType } from '../../types/global';
import { parseMarkdown, parseCell } from '../markdown/parse';
import FileIcon from '../components/FileIcon.vue';

/**
 * 文件列表
 */
const fileList = ref<FileType[]>([]);
/**
 * 单元格列表
 */
const cellList = ref<CellType[]>([]);

// 当前打开的图片路径
const currentImagePath = ref('');

const fileStore = useFileStore();

/**
 * 文件右键点击
 */
function fileRightClickHandle(evet: MouseEvent,file: FileType) {
    console.log(evet.clientX, evet.clientY);
    window.jxt.showContentMenu!({
        x: evet.clientX,
        y: evet.clientY,
        menus: [
            {
                label: '复制',
                keyboard: ['ctrl','c'],
                click: () => {
                }
            },
            {
                label: '剪切',
                keyboard: ['ctrl','x'],
                click: () => {
                }
            },
            {
                label: '复制路径',
                keyboard: ['ctrl','alt','c'],
                click: () => {
                }
            },
            {
                label: '重命名',
                keyboard: ['f2'],
                click: () => {
                }
            },
            {
                label: '打开文件资源管理器',
                keyboard: ['ctrl','alt','r'],
                click: () => {
                    window.electronAPI.showItemInFolder(file.path);
                }
            },
            {
                label: '删除',
                keyboard: ['del'],
                click: () => {
                }
            },

        ]
    });
}

/**
 * 键盘按下shift+enter
 */
function keyboardShiftEnter() {
    console.log("shift+enter");
}

/**
 * 单元格失去焦点
 */
function cellFouseOut(event: FocusEvent, item: CellType) {
    const newMd = (event.target as HTMLDivElement).innerText;
    if (newMd !== item.md) {
        item.md = newMd;
        parseCell(newMd)
            .then((html: string) => {
                item.html = html;
            })
            .catch(() => {
                item.html = newMd;
            });
    }
}

/**
 * 监听添加新文件
 */
watch(() => fileStore.currentRoot, (newRoot) => {
    if (newRoot) {
        open(newRoot.path, newRoot.type);
    }
})

/**
 * 打开目录
 * @param root 目录路径
 */
function openDirectory(root: string) {
    window.electronAPI.readDirectory(root)
        .then((res) => {
            console.log(res);
        })
}

/**
 * 打开文件
 * @param root 文件路径
 */
function openFile(root: string) {
    window.electronAPI.getFileStat(root)
        .then((res) => {
            fileList.value = [];
            fileList.value.push({
                name: res.name,
                path: root,
                ext: res.ext,
                fileName: res.fileName,
                type: "file"
            });
        })
        .catch(() => {
            window.jxt.showModal!({
                title: "错误",
                message: "获取文件失败"
            })
        })
    window.electronAPI.readFile(root, "utf8")
        .then((res) => {
            parseMarkdown(res)
                .then((cells) => {
                    cellList.value = cells;
                });
            currentImagePath.value = root;
        }).catch(() => {
            window.jxt.showModal!({
                title: "错误",
                message: "打开文件失败"
            });
        });
}

/**
 * 打开文件或文件夹
 * @param root 文件路径
 * @param type 文件类型
 */
function open(root: string, type: "file" | "directory") {
    if (type === "file") {
        openFile(root);
    } else {
        openDirectory(root);
    }
}

onMounted(() => {
    const oldRoot = fileStore.getCurrentRoot;
    if (oldRoot) {
        open(oldRoot.path, oldRoot.type);
    }
});

</script>

<style scoped>
.home-content-container {
    flex: 1;
    height: calc(100vh - var(--jxt-head-bar-title-height));
    color: var(--jxt-text-color-1);
    overflow-y: auto;
    overflow-x: hidden;
    padding: 50px 0;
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
    display: flex;
    flex-direction: column;
}

.home-files-container {
    width: 20%;
    max-width: 240px;
    height: calc(100vh - var(--jxt-head-bar-title-height));
    overflow-y: auto;
    overflow-x: hidden;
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