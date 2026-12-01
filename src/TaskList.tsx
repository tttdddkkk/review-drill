import { useState } from "react";
import { initialTasks } from "./tasks";
import type { Task } from "./tasks";

export function TaskList() {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [query, setQuery] = useState("");

  const toggle = (id: number) => {
    setTasks((current) =>
      current.map((task) =>
        task.id === id ? { ...task, done: !task.done } : task,
      ),
    );
  };

  const keyword = query.trim().toLowerCase();
  const visibleTasks = tasks.filter((task) => {
    if (keyword === "") {
      return true;
    }
    return !task.done && task.title.toLowerCase().includes(keyword);
  });

  return (
    <section>
      <h2>タスク</h2>
      <input
        type="search"
        value={query}
        placeholder="タイトルで絞り込む"
        aria-label="タスクの絞り込み"
        onChange={(event) => setQuery(event.target.value)}
      />
      {visibleTasks.length === 0 ? (
        <p>該当するタスクはありません</p>
      ) : (
        <p>{tasks.length}件</p>
      )}
      <ul>
        {visibleTasks.map((task) => (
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
