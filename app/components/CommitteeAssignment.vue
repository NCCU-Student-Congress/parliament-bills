<template>
  <section class="assign" aria-labelledby="assign-title">
    <div class="assign-head">
      <div>
        <h2 id="assign-title" class="assign-title">委員會分配</h2>
        <p class="assign-hint hint-pointer">
          拖曳議員到委員會即可加入；在委員會之間拖曳會移動。也可以點選議員後按「加入」。
        </p>
        <p class="assign-hint hint-touch">點選議員，再按委員會的「加入」；按名字旁的 × 移出。</p>
      </div>
      <div class="assign-actions">
        <span v-if="changeCount" class="assign-dirty">有 {{ changeCount }} 項未儲存變更</span>
        <button class="btn btn-secondary" type="button" :disabled="saving" @click="cancel">
          取消
        </button>
        <button
          class="btn btn-primary"
          type="button"
          :disabled="saving || !changeCount"
          @click="save"
        >
          {{ saving ? '儲存中…' : '儲存分配' }}
        </button>
      </div>
    </div>

    <p v-if="error" class="assign-error" role="alert">{{ error }}</p>

    <div class="assign-body">
      <div
        class="pool"
        data-drop="pool"
        :class="{ 'drop-over': dropTarget === 'pool' && drag?.from !== 'pool' }"
      >
        <div class="pool-head">
          <h3 class="box-title">議員（{{ users.length }}）</h3>
          <button
            v-if="selected.size"
            class="text-button"
            type="button"
            @click="selected = new Set()"
          >
            清除選取（{{ selected.size }}）
          </button>
        </div>
        <input
          v-model="filter"
          type="search"
          class="pool-filter"
          placeholder="搜尋議員"
          aria-label="搜尋議員"
        />
        <ul class="chip-list" aria-label="議員">
          <li v-for="user in visibleUsers" :key="user.id">
            <button
              class="chip"
              :class="{ selected: selected.has(user.id), dragging: isDragging('pool', user.id) }"
              type="button"
              :aria-pressed="selected.has(user.id)"
              :aria-label="`${user.name}，${committeeCount(user.id)} 個委員會`"
              @click="toggleSelected(user.id)"
              @pointerdown="startDrag($event, 'pool', user.id)"
            >
              {{ user.name }}
              <span v-if="committeeCount(user.id)" class="chip-count" aria-hidden="true">{{
                committeeCount(user.id)
              }}</span>
            </button>
          </li>
        </ul>
      </div>

      <div class="boxes">
        <section
          v-for="committee in committees"
          :key="committee.id"
          class="box"
          :data-drop="committee.id"
          :class="{ 'drop-over': dropTarget === committee.id && drag?.from !== committee.id }"
          :aria-labelledby="`assign-committee-${committee.id}`"
        >
          <h3 :id="`assign-committee-${committee.id}`" class="box-title">
            {{ committee.name }}（{{ members(committee.id).length }}）
          </h3>
          <ul class="chip-list">
            <li v-for="user in members(committee.id)" :key="user.id">
              <span
                class="chip member"
                :class="{ dragging: isDragging(committee.id, user.id) }"
                @pointerdown="startDrag($event, committee.id, user.id)"
              >
                {{ user.name }}
                <button
                  class="chip-remove"
                  type="button"
                  :aria-label="`將 ${user.name} 移出${committee.name}`"
                  @click="remove(committee.id, user.id)"
                >
                  <XMarkIcon class="h-4 w-4" aria-hidden="true" />
                </button>
              </span>
            </li>
            <li v-if="!members(committee.id).length" class="box-empty">尚無委員</li>
          </ul>
          <button
            v-if="selected.size"
            class="btn btn-secondary box-add"
            type="button"
            :disabled="!addableCount(committee.id)"
            @click="addSelected(committee.id)"
          >
            加入選取的 {{ addableCount(committee.id) }} 人
          </button>
        </section>
      </div>
    </div>

    <div
      v-if="drag?.active"
      class="drag-preview"
      aria-hidden="true"
      :style="{ translate: `${drag.x}px ${drag.y}px` }"
    >
      {{ userName(drag.userId) }}
    </div>
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>
  </section>
</template>

<script setup lang="ts">
  import { XMarkIcon } from '@heroicons/vue/24/outline';
  import type { Committee, User } from '~~/shared/types/bill';

  type Source = 'pool' | number;

  const props = defineProps<{ committees: Committee[]; users: User[] }>();
  const emit = defineEmits<{ saved: []; close: [] }>();

  // Pointer travel before a press on a chip counts as a drag rather than a click.
  const DRAG_THRESHOLD = 5;

  function membershipsFromUsers() {
    const map: Record<number, number[]> = {};
    for (const committee of props.committees) map[committee.id] = [];
    for (const user of props.users) {
      for (const id of user.committeeIds) map[id]?.push(user.id);
    }
    return map;
  }

  const initial = membershipsFromUsers();
  const draft = ref<Record<number, number[]>>(structuredClone(initial));
  const selected = ref(new Set<number>());
  const filter = ref('');
  const saving = ref(false);
  const error = ref('');
  const announcement = ref('');
  const dropTarget = ref<Source | null>(null);
  const drag = ref<{
    from: Source;
    userId: number;
    pointerId: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
    active: boolean;
  } | null>(null);
  let suppressClick = false;

  const usersById = computed(() => new Map(props.users.map((user) => [user.id, user])));
  const visibleUsers = computed(() => {
    const query = filter.value.trim();
    return query ? props.users.filter((user) => user.name.includes(query)) : props.users;
  });

  const changeCount = computed(() => {
    let count = 0;
    for (const committee of props.committees) {
      const before = new Set(initial[committee.id]);
      const after = new Set(draft.value[committee.id]);
      for (const id of after) if (!before.has(id)) count++;
      for (const id of before) if (!after.has(id)) count++;
    }
    return count;
  });

  function userName(userId: number) {
    return usersById.value.get(userId)?.name ?? '';
  }

  function committeeName(committeeId: number) {
    return props.committees.find((committee) => committee.id === committeeId)?.name ?? '';
  }

  function members(committeeId: number) {
    return (draft.value[committeeId] ?? [])
      .map((id) => usersById.value.get(id))
      .filter((user): user is User => Boolean(user));
  }

  function committeeCount(userId: number) {
    return props.committees.filter((committee) => draft.value[committee.id]?.includes(userId))
      .length;
  }

  function addableCount(committeeId: number) {
    return [...selected.value].filter((id) => !draft.value[committeeId]?.includes(id)).length;
  }

  function announce(message: string) {
    announcement.value = '';
    setTimeout(() => (announcement.value = message), 50);
  }

  function add(committeeId: number, userId: number) {
    const list = draft.value[committeeId];
    if (!list || list.includes(userId)) return false;
    list.push(userId);
    return true;
  }

  function remove(committeeId: number, userId: number) {
    const list = draft.value[committeeId];
    if (!list) return;
    draft.value[committeeId] = list.filter((id) => id !== userId);
    announce(`已將 ${userName(userId)} 移出${committeeName(committeeId)}`);
  }

  function addSelected(committeeId: number) {
    const added = [...selected.value].filter((id) => add(committeeId, id));
    if (added.length) announce(`已將 ${added.length} 位議員加入${committeeName(committeeId)}`);
  }

  function toggleSelected(userId: number) {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const next = new Set(selected.value);
    if (next.has(userId)) next.delete(userId);
    else next.add(userId);
    selected.value = next;
  }

  function isDragging(from: Source, userId: number) {
    return Boolean(drag.value?.active && drag.value.from === from && drag.value.userId === userId);
  }

  // Touch keeps scrolling the page; phones and tablets use tap-to-select and 加入 instead.
  function startDrag(event: PointerEvent, from: Source, userId: number) {
    if (event.pointerType === 'touch' || event.button !== 0 || drag.value) return;
    if ((event.target as HTMLElement).closest('.chip-remove')) return;
    const element = event.currentTarget as HTMLElement;
    element.setPointerCapture(event.pointerId);
    drag.value = {
      from,
      userId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
    };
    element.addEventListener('pointermove', onPointerMove);
    element.addEventListener('pointerup', onPointerUp);
    element.addEventListener('pointercancel', endDrag);
    element.addEventListener('lostpointercapture', endDrag);
  }

  function onPointerMove(event: PointerEvent) {
    const current = drag.value;
    if (!current || event.pointerId !== current.pointerId) return;
    current.x = event.clientX;
    current.y = event.clientY;
    if (
      !current.active &&
      Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > DRAG_THRESHOLD
    ) {
      current.active = true;
      document.documentElement.classList.add('assign-dragging');
    }
    if (current.active) dropTarget.value = targetAt(event.clientX, event.clientY);
  }

  // Several containers can receive a drop, so the target comes from what is under the pointer.
  function targetAt(x: number, y: number): Source | null {
    const zone = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
    if (!zone) return null;
    return zone.dataset.drop === 'pool' ? 'pool' : Number(zone.dataset.drop);
  }

  function onPointerUp(event: PointerEvent) {
    const current = drag.value;
    if (!current || event.pointerId !== current.pointerId) return;
    if (current.active) {
      // Only pool chips are buttons, and the click that follows a drag must not toggle them.
      suppressClick = current.from === 'pool';
      drop(current.from, current.userId, targetAt(event.clientX, event.clientY));
    }
    endDrag(event);
  }

  function drop(from: Source, userId: number, to: Source | null) {
    if (to === null || to === from) return;
    const name = userName(userId);
    if (to === 'pool') {
      remove(from as number, userId);
      return;
    }
    const added = add(to, userId);
    if (from !== 'pool') {
      draft.value[from] = (draft.value[from] ?? []).filter((id) => id !== userId);
      announce(`已將 ${name} 從${committeeName(from)}移到${committeeName(to)}`);
    } else if (added) {
      announce(`已將 ${name} 加入${committeeName(to)}`);
    }
  }

  function endDrag(event: Event) {
    const element = event.currentTarget as HTMLElement | null;
    element?.removeEventListener('pointermove', onPointerMove);
    element?.removeEventListener('pointerup', onPointerUp);
    element?.removeEventListener('pointercancel', endDrag);
    element?.removeEventListener('lostpointercapture', endDrag);
    if (drag.value && element?.hasPointerCapture(drag.value.pointerId)) {
      element.releasePointerCapture(drag.value.pointerId);
    }
    drag.value = null;
    dropTarget.value = null;
    document.documentElement.classList.remove('assign-dragging');
  }

  function cancelDragOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !drag.value?.active) return;
    event.preventDefault();
    suppressClick = drag.value.from === 'pool';
    drag.value = null;
    dropTarget.value = null;
    document.documentElement.classList.remove('assign-dragging');
    announce('已取消拖曳');
  }

  async function save() {
    if (saving.value || !changeCount.value) return;
    saving.value = true;
    error.value = '';
    try {
      const response = await fetch('/api/committees/members', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          committees: props.committees.map((committee) => ({
            committeeId: committee.id,
            userIds: draft.value[committee.id] ?? [],
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.message || data?.statusMessage || '儲存失敗');
      Object.assign(initial, JSON.parse(JSON.stringify(draft.value)));
      emit('saved');
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : '儲存失敗';
    } finally {
      saving.value = false;
    }
  }

  function cancel() {
    if (changeCount.value && !window.confirm('委員會分配尚未儲存，確定要放棄變更嗎？')) return;
    emit('close');
  }

  function warnBeforeUnload(event: BeforeUnloadEvent) {
    if (changeCount.value) event.preventDefault();
  }

  onMounted(() => {
    window.addEventListener('beforeunload', warnBeforeUnload);
    window.addEventListener('keydown', cancelDragOnEscape);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', warnBeforeUnload);
    window.removeEventListener('keydown', cancelDragOnEscape);
    document.documentElement.classList.remove('assign-dragging');
  });

  defineExpose({ hasUnsavedChanges: () => changeCount.value > 0 });
</script>

<style scoped>
  .assign {
    min-width: 0;
    border: 1px solid #dcdce2;
    border-radius: 8px;
    background: #fff;
    padding: 1.25rem;
    box-shadow: 0 10px 32px rgba(0, 0, 36, 0.05);
  }

  .assign-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1rem;
    border-bottom: 1px solid #dcdce2;
    padding-bottom: 1rem;
  }

  .assign-title {
    color: #12122b;
    font-size: 1.25rem;
    font-weight: 900;
  }

  .assign-hint {
    margin-top: 0.25rem;
    color: #5a5a70;
    font-size: 0.875rem;
    font-weight: 650;
  }

  /* Touch has no drag here, so phones and tablets get the tap instructions instead. */
  .hint-touch {
    display: none;
  }

  @media (pointer: coarse) {
    .hint-pointer {
      display: none;
    }

    .hint-touch {
      display: block;
    }
  }

  .assign-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
  }

  .assign-dirty {
    color: #c40010;
    font-size: 0.875rem;
    font-weight: 800;
  }

  .assign-error {
    margin-bottom: 1rem;
    border: 1px solid #fecaca;
    border-radius: 8px;
    background: #fef2f2;
    padding: 0.75rem 1rem;
    color: #b91c1c;
    font-size: 0.875rem;
    font-weight: 700;
  }

  .assign-body {
    display: grid;
    gap: 1rem;
  }

  @media (min-width: 1024px) {
    .assign-body {
      grid-template-columns: minmax(16rem, 20rem) minmax(0, 1fr);
      align-items: start;
    }

    /* The pool stays in view while scrolling down to lower committees. */
    .pool {
      position: sticky;
      top: 5rem;
      max-block-size: calc(100dvb - 6rem);
      overflow-y: auto;
      overscroll-behavior: contain;
    }
  }

  .pool,
  .box {
    border: 1px solid #dcdce2;
    border-radius: 8px;
    background: #f9f9fb;
    padding: 0.75rem;
    transition:
      border-color 0.12s ease,
      background-color 0.12s ease;
  }

  .drop-over {
    border-color: #e60012;
    background: #fff5f5;
  }

  .pool-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .pool-filter {
    width: 100%;
    margin-block: 0.5rem 0.75rem;
    border: 1px solid #dcdce2;
    border-radius: 8px;
    background: #fff;
    padding: 0.6rem 0.75rem;
    color: #12122b;
    font-size: 0.925rem;
    font-weight: 650;
  }

  .boxes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr));
    gap: 1rem;
  }

  .box {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-block-size: 8rem;
  }

  .box-title {
    color: #12122b;
    font-size: 0.95rem;
    font-weight: 900;
  }

  .box-empty {
    color: #8a8a9a;
    font-size: 0.85rem;
    font-weight: 700;
  }

  .box-add {
    align-self: flex-start;
    margin-top: auto;
  }

  .chip-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    min-block-size: 2rem;
    border: 1px solid #dcdce2;
    border-radius: 999px;
    background: #fff;
    padding: 0.2rem 0.7rem;
    color: #12122b;
    font-size: 0.875rem;
    font-weight: 750;
    cursor: grab;
    -webkit-user-select: none;
    user-select: none;
  }

  .chip.member {
    padding-inline-end: 0.25rem;
  }

  .chip.selected {
    border-color: #000024;
    background: #000024;
    color: #fff;
  }

  .chip.dragging {
    opacity: 0.4;
  }

  .chip:focus-visible,
  .chip-remove:focus-visible {
    outline: 2px solid var(--sc-focus-ring);
    outline-offset: 2px;
  }

  .chip-count {
    border-radius: 999px;
    background: #ececf0;
    padding: 0 0.4rem;
    color: #5a5a70;
    font-size: 0.75rem;
  }

  .chip.selected .chip-count {
    background: rgba(255, 255, 255, 0.2);
    color: #fff;
  }

  .chip-remove {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: 1.5rem;
    min-block-size: 1.5rem;
    border-radius: 999px;
    color: #5a5a70;
    cursor: pointer;
  }

  .chip-remove:hover {
    background: #fff0f1;
    color: #c40010;
  }

  /* Mouse and pen drag the chip itself; touch scrolls the page and uses tap-to-select. */
  @media (pointer: fine) {
    .chip {
      touch-action: none;
    }
  }

  @media (pointer: coarse) {
    .chip {
      min-block-size: 2.75rem;
      cursor: pointer;
    }

    .chip-remove {
      min-inline-size: 2.25rem;
      min-block-size: 2.25rem;
    }
  }

  .drag-preview {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 60;
    border-radius: 999px;
    background: #000024;
    padding: 0.3rem 0.8rem;
    color: #fff;
    font-size: 0.875rem;
    font-weight: 800;
    box-shadow: 0 10px 24px rgba(0, 0, 36, 0.25);
    pointer-events: none;
    margin: 0.5rem 0 0 0.5rem;
  }

  :global(html.assign-dragging),
  :global(html.assign-dragging *) {
    cursor: grabbing !important;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (max-width: 639px) {
    .assign {
      padding: 1rem;
    }

    /* At least 16px, so iOS does not zoom in when the field gets focus. */
    .pool-filter {
      font-size: 1rem;
    }
  }
</style>
