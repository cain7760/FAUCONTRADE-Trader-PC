<script setup>
defineProps({ compact: Boolean })
</script>

<template>
  <el-button class="ft-outline-action" :class="{ 'is-compact': compact }" size="small"><slot /></el-button>
</template>

<style>
.ft-outline-action.el-button { --ft-action-color: var(--el-color-primary); }
.ft-outline-action.el-button--danger { --ft-action-color: var(--el-color-danger); }
.ft-outline-action.el-button{height:28px;padding:0 10px;border:1px solid var(--ft-action-color);border-radius:3px;background:transparent;color:var(--ft-action-color);font-size:12px;font-weight:400}
.ft-outline-action.el-button.is-compact{width:40px;height:22px;padding:0;line-height:20px}
.ft-outline-action.el-button:hover:not(:disabled){background:color-mix(in srgb, var(--ft-action-color) 10%, transparent);color:var(--ft-action-color);border-color:var(--ft-action-color)}
.ft-outline-action.el-button.is-disabled{background:transparent;color:var(--ft-action-color);border-color:var(--ft-action-color);opacity:.45;cursor:not-allowed}
</style>
