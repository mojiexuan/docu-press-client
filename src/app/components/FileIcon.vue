<template>
    <img class="file-icon" :src="fileSrc" alt="图标icon" />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { getIcon } from "../utils/file_import.ts";

const props = defineProps({
    ext:{
        type: String,
        default: ""
    }
})

const fileSrc = computed(()=>{
    console.log(props.ext);
    return getIcon(props.ext);
});

</script>

<style scoped>
.file-icon {
    width: 1.25rem;
    height: 1.25rem;
}
</style>