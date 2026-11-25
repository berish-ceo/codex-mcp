import { z } from "zod";
import { defineCapability } from "../capability.js";

export default defineCapability({
  name: "codex_agent",
  title: "Codex agent",
  description:
    "Свободная исследовательская задача для локального Codex только для чтения: поиск по коду, документам и сети с ответом в Markdown. " +
    "Файлы агент не меняет. С workdir он работает в каталоге проекта и видит его AGENTS.md, без него стартует в пустом временном каталоге. " +
    "Уточнение — через codex_continue.",
  input: z.object({
    task: z.string().min(1).describe("Задача для агента: что найти или выяснить и в каком виде вернуть ответ"),
    workdir: z
      .string()
      .optional()
      .describe("Абсолютный путь к проекту. Без него агент стартует в пустом временном каталоге"),
  }),
  defaults: { timeoutSeconds: 300 },
  prompt: ({ task }) => task,
});
