export interface Task {
  id: number
  title: string
  note: string
  done: boolean
}

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || a.id - b.id)
}

export function filterTasks(tasks: Task[], query: string): Task[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return tasks
  return tasks.filter((task) => {
    const text = `${task.title} ${task.note}`.toLowerCase()
    return words.some((word) => text.includes(word))
  })
}
