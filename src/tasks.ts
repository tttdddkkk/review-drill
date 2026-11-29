export interface Task {
  id: number
  title: string
  note: string
  done: boolean
}

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || a.id - b.id)
}
