import { useState } from "react";
import { initialTasks } from "./tasks";
import type { Task } from "./tasks";

export function TaskList() {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);

  const toggle = (id: number) => {
    setTasks((current) =>
      current.map((task) =>
        task.id === id ? { ...task, done: !task.done } : task,
      ),
    );
  };

  return (
    <section>
      <h2>タスク</h2>
      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            <label>
              <input
                type="checkbox"
                checked={task.done}
                onChange={() => toggle(task.id)}
              />
              {task.title}
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
