<script setup lang="ts">
import { computed, ref } from 'vue'
import { filterTasks, sortTasks, type Task } from './tasks'

const props = defineProps<{ tasks: Task[] }>()
const emit = defineEmits<{ (e: 'toggle', id: number): void }>()

const query = ref('')
const visible = computed(() => sortTasks(filterTasks(props.tasks, query.value)))
</script>

<template>
  <section class="task-list">
    <div class="filter">
      <input v-model="query" type="search" placeholder="キーワードで絞り込む" aria-label="タスクを絞り込む" />
    </div>
    <p v-if="visible.length === 0" class="empty">該当するタスクはありません</p>
    <ul v-else>
      <li v-for="task in visible" :key="task.id" :class="{ done: task.done }">
        <label>
          <input type="checkbox" :checked="task.done" @change="emit('toggle', task.id)" />
          {{ task.title }}
        </label>
        <p class="note">{{ task.note }}</p>
      </li>
    </ul>
  </section>
</template>
