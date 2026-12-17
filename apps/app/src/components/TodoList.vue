<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue"
import { Trash2 } from "@lucide/vue"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { useTodos } from "@/composables/useTodos"

const { todos, loading, creating, busyIds, error, load, add, toggle, remove } = useTodos()

const draft = ref("")
// True after an add fails. The next edit of the draft clears it.
const addFailed = ref(false)
watch(draft, () => {
  addFailed.value = false
})

const total = computed(() => todos.value.length)
const done = computed(() => todos.value.filter((todo) => todo.done).length)
const summary = computed(() =>
  loading.value
    ? "Loading…"
    : `${total.value} ${total.value === 1 ? "item" : "items"} · ${done.value} done`,
)

onMounted(() => {
  void load()
})

async function submit(): Promise<void> {
  const result = await add(draft.value)
  if (result === "created") draft.value = ""
  else if (result === "failed") addFailed.value = true
}

function onEnter(event: KeyboardEvent): void {
  // Enter also ends an IME composition. That Enter must not submit the half-typed text.
  if (event.isComposing) return
  void submit()
}
</script>

<template>
  <main class="mx-auto max-w-xl p-6">
    <Card>
      <CardHeader>
        <CardTitle>Todos</CardTitle>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="flex gap-2">
          <Input
            v-model="draft"
            aria-label="New to-do title"
            placeholder="What needs to be done?"
            maxlength="255"
            :aria-invalid="addFailed || undefined"
            :aria-describedby="error ? 'todo-error' : undefined"
            @keydown.enter="onEnter"
          />
          <Button :disabled="creating || loading" @click="submit">Add</Button>
        </div>
        <p v-if="error" id="todo-error" role="alert" class="text-sm text-destructive">
          {{ error.message }}
          <span v-if="error.requestId">(request id: {{ error.requestId }})</span>
        </p>
        <ul class="space-y-2" :aria-busy="loading || undefined">
          <li v-for="todo in todos" :key="todo.id" class="flex items-center gap-3">
            <Checkbox
              :model-value="todo.done"
              :aria-label="`Mark ${todo.title} as done`"
              :disabled="busyIds.has(todo.id)"
              @update:model-value="toggle(todo)"
            />
            <!-- min-w-0 lets the flex item shrink, so break-words can wrap a long word. -->
            <span class="min-w-0 flex-1 break-words" :class="{ 'line-through': todo.done }">
              {{ todo.title }}
            </span>
            <Button
              variant="ghost"
              size="icon"
              :aria-label="`Delete ${todo.title}`"
              :disabled="busyIds.has(todo.id)"
              @click="remove(todo)"
            >
              <Trash2 />
            </Button>
          </li>
        </ul>
      </CardContent>
      <CardFooter class="text-sm text-muted-foreground">{{ summary }}</CardFooter>
    </Card>
  </main>
</template>
