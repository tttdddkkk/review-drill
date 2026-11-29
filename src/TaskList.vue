<script setup lang="ts">
import { computed } from 'vue'
import { sortTasks, type Task } from './tasks'

const props = defineProps<{ tasks: Task[] }>()
const emit = defineEmits<{ (e: 'toggle', id: number): void }>()

const sorted = computed(() => sortTasks(props.tasks))
</script>

<template>
  <section class="task-list">
    <ul>
      <li v-for="task in sorted" :key="task.id" :class="{ done: task.done }">
        <label>
          <input type="checkbox" :checked="task.done" @change="emit('toggle', task.id)" />
          {{ task.title }}
        </label>
        <p class="note">{{ task.note }}</p>
      </li>
    </ul>
  </section>
</template>
