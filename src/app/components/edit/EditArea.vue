<template>
  <div id="editArea" class="edit-area"></div>
</template>

<script setup lang="ts">
import { watch, ref, onMounted } from "vue";
import Vditor from "vditor";
import "vditor/src/assets/less/index.less";
import { toolbar,emoji } from "../../utils/vditor_options";

const vditor = ref<Vditor>();

const props = defineProps({
  md: {
    type: String,
    default: "",
  },
});

/**
 * 监听markdown内容变化
 */
watch(
  () => props.md,
  async (newVal) => {
    vditor.value?.insertValue(newVal);
  },
  {
    immediate: true,
  }
);

onMounted(() => {
  vditor.value = new Vditor("editArea", {
    theme: "classic",
    width:'100%',
    height:'100%',
    toolbar:toolbar,
    toolbarConfig:{
      pin:true
    },
    counter:{
      enable:true
    },
    preview: {
      hljs:{
        enable:true,
        style:'github',
        lineNumber:true
      },
      math:{
        inlineDigit: true,
        engine:'KaTeX'
      }
    },
    hint:{
      emoji:emoji
    },
    outline:{
      enable:true,
      position:'right'
    }
  });
});
</script>

<style scoped>
.edit-area {
  width: 100%;
  height: 100%;
}
</style>
