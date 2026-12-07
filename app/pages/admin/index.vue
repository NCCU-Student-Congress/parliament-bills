<template>
  <div class="mx-auto max-w-7xl pb-8 sm:px-4 sm:py-8">
    <div
      class="mb-8 flex flex-col gap-4 border-b border-[#dcdce2] pb-5 md:flex-row md:items-end md:justify-between"
    >
      <div>
        <p class="text-sm font-black text-[#e60012]">後台</p>
        <h1 class="mt-1 text-3xl font-black text-[#12122b]">資料管理</h1>
      </div>
      <NuxtLink to="/proposals/new" class="btn btn-primary self-start md:self-auto"
        >新增議案</NuxtLink
      >
    </div>

    <div class="admin-tabs" role="tablist" aria-label="後台子分頁">
      <button
        class="admin-tab"
        :class="{ active: activeAdminTab === 'meetings' }"
        type="button"
        role="tab"
        id="admin-tab-meetings"
        :tabindex="activeAdminTab === 'meetings' ? 0 : -1"
        :aria-selected="activeAdminTab === 'meetings'"
        @click="setActiveAdminTab('meetings')"
        @keydown="onTabKeydown"
      >
        會議控制台
      </button>
      <button
        class="admin-tab"
        :class="{ active: activeAdminTab === 'scheduling' }"
        type="button"
        role="tab"
        id="admin-tab-scheduling"
        :tabindex="activeAdminTab === 'scheduling' ? 0 : -1"
        :aria-selected="activeAdminTab === 'scheduling'"
        @click="setActiveAdminTab('scheduling')"
        @keydown="onTabKeydown"
      >
        議案排案
      </button>
      <button
        class="admin-tab"
        :class="{ active: activeAdminTab === 'agenda' }"
        type="button"
        role="tab"
        id="admin-tab-agenda"
        :tabindex="activeAdminTab === 'agenda' ? 0 : -1"
        :aria-selected="activeAdminTab === 'agenda'"
        @click="setActiveAdminTab('agenda')"
        @keydown="onTabKeydown"
      >
        設定議程
      </button>
      <button
        class="admin-tab"
        :class="{ active: activeAdminTab === 'minutes' }"
        type="button"
        role="tab"
        id="admin-tab-minutes"
        :tabindex="activeAdminTab === 'minutes' ? 0 : -1"
        :aria-selected="activeAdminTab === 'minutes'"
        @click="setActiveAdminTab('minutes')"
        @keydown="onTabKeydown"
      >
        製作會議記錄
      </button>
      <button
        class="admin-tab"
        :class="{ active: activeAdminTab === 'reference' }"
        type="button"
        role="tab"
        id="admin-tab-reference"
        :tabindex="activeAdminTab === 'reference' ? 0 : -1"
        :aria-selected="activeAdminTab === 'reference'"
        @click="setActiveAdminTab('reference')"
        @keydown="onTabKeydown"
      >
        基本資料
      </button>
      <button
        class="admin-tab"
        :class="{ active: activeAdminTab === 'legislators' }"
        type="button"
        role="tab"
        id="admin-tab-legislators"
        :tabindex="activeAdminTab === 'legislators' ? 0 : -1"
        :aria-selected="activeAdminTab === 'legislators'"
        @click="setActiveAdminTab('legislators')"
        @keydown="onTabKeydown"
      >
        議員
      </button>
    </div>

    <div
      v-if="activeAdminTab === 'reference'"
      role="tabpanel"
      aria-labelledby="admin-tab-reference"
      class="grid gap-6 xl:grid-cols-2"
    >
      <section class="admin-section">
        <div class="section-head">
          <h2 class="section-title">會期</h2>
        </div>

        <button class="btn btn-primary" type="button" :disabled="isSubmitting" @click="addSession">
          新增會期
        </button>

        <div class="table-wrap" role="region" aria-label="會期列表" tabindex="0">
          <table class="admin-table">
            <thead>
              <tr>
                <th>代碼</th>
                <th>名稱</th>
                <th>期間</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="session in sessions" :key="session.id" class="data-row">
                <td data-label="代碼">{{ session.id }}</td>
                <td data-label="名稱">{{ session.title }}</td>
                <td data-label="期間">{{ formatRange(session.startsAt, session.endsAt) }}</td>
                <td data-label="操作">
                  <button
                    v-if="isFutureSession(session)"
                    class="icon-action danger"
                    type="button"
                    :aria-label="`刪除會期 ${session.title}`"
                    :title="`刪除會期 ${session.title}`"
                    @click="deleteResource('sessions', session.id, '會期')"
                  >
                    <TrashIcon class="h-5 w-5" aria-hidden="true" />
                  </button>
                </td>
              </tr>
              <tr v-if="sessionsLoading">
                <td colspan="4" class="loading-cell"><LoadingSpinner /></td>
              </tr>
              <tr v-else-if="sessions.length === 0">
                <td colspan="4" class="empty-cell">尚無會期</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="admin-section">
        <div class="section-head">
          <h2 class="section-title">委員會</h2>
        </div>

        <form class="form-grid" @submit.prevent="submitCommittee">
          <label class="field">
            <span>名稱</span>
            <input v-model="committeeForm.name" required class="control" placeholder="程序委員會" />
          </label>
          <div class="form-actions">
            <button
              class="btn btn-primary w-28 justify-center"
              type="submit"
              :disabled="isSubmitting"
            >
              {{ editingCommitteeId === null ? '新增委員會' : '儲存委員會' }}
            </button>
            <button
              v-if="editingCommitteeId !== null"
              class="btn btn-secondary"
              type="button"
              @click="resetCommitteeForm"
            >
              取消
            </button>
          </div>
        </form>

        <div class="table-wrap" role="region" aria-label="委員會列表" tabindex="0">
          <table class="admin-table">
            <thead>
              <tr>
                <th>名稱</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="committee in committees" :key="committee.id" class="data-row">
                <td data-label="名稱">{{ committee.name }}</td>
                <td data-label="操作">
                  <div class="row-actions">
                    <button
                      class="icon-action"
                      type="button"
                      :aria-label="`編輯委員會 ${committee.name}`"
                      :title="`編輯委員會 ${committee.name}`"
                      @click="editCommittee(committee)"
                    >
                      <PencilIcon class="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      class="icon-action danger"
                      type="button"
                      :aria-label="`刪除委員會 ${committee.name}`"
                      :title="`刪除委員會 ${committee.name}`"
                      @click="deleteResource('committees', committee.id, '委員會')"
                    >
                      <TrashIcon class="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="committeesLoading">
                <td colspan="2" class="loading-cell"><LoadingSpinner /></td>
              </tr>
              <tr v-else-if="committees.length === 0">
                <td colspan="2" class="empty-cell">尚無委員會</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="admin-section xl:col-span-2">
        <div class="section-head">
          <h2 class="section-title">機關</h2>
        </div>

        <form class="form-grid" @submit.prevent="submitAgency">
          <label class="field">
            <span>名稱</span>
            <input v-model="agencyForm.name" required class="control" placeholder="學生會" />
          </label>
          <label class="field">
            <span>團體 Email</span>
            <input v-model="agencyForm.email" required type="email" class="control" />
          </label>
          <div class="form-actions">
            <button
              class="btn btn-primary w-28 justify-center"
              type="submit"
              :disabled="isSubmitting"
            >
              {{ editingAgencyId === null ? '新增機關' : '儲存機關' }}
            </button>
            <button
              v-if="editingAgencyId !== null"
              class="btn btn-secondary"
              type="button"
              @click="resetAgencyForm"
            >
              取消
            </button>
          </div>
        </form>

        <div class="table-wrap" role="region" aria-label="機關列表" tabindex="0">
          <table class="admin-table admin-table-wide">
            <thead>
              <tr>
                <th>名稱</th>
                <th>團體 Email</th>
                <th>帳號啟用</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="agency in activeAgencies" :key="agency.id" class="data-row">
                <td data-label="名稱">
                  {{ agency.name }}<span v-if="agency.isSecretariat">（系統管理）</span>
                </td>
                <td data-label="團體 Email">{{ agency.email ?? '未設定' }}</td>
                <td data-label="帳號啟用">{{ agency.hasPassword ? '已啟用' : '未啟用' }}</td>
                <td data-label="操作">
                  <div class="row-actions">
                    <button
                      v-if="agency.accountId"
                      class="icon-action"
                      type="button"
                      :aria-label="`重寄歡迎信給 ${agency.name}`"
                      :title="`重寄歡迎信給 ${agency.name}`"
                      @click="
                        resendWelcomeEmail({
                          id: agency.accountId,
                          name: agency.name,
                          hasPassword: agency.hasPassword,
                        })
                      "
                    >
                      <EnvelopeIcon class="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      class="icon-action"
                      type="button"
                      :aria-label="`編輯機關 ${agency.name}`"
                      :title="`編輯機關 ${agency.name}`"
                      @click="editAgency(agency)"
                    >
                      <PencilIcon class="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      v-if="!agency.isSecretariat"
                      class="icon-action"
                      type="button"
                      :aria-label="`封存機關 ${agency.name}`"
                      :title="`封存機關 ${agency.name}`"
                      @click="setArchived('agencies', agency.id, agency.name, true)"
                    >
                      <ArchiveBoxArrowDownIcon class="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="agenciesLoading">
                <td colspan="4" class="loading-cell"><LoadingSpinner /></td>
              </tr>
              <tr v-else-if="activeAgencies.length === 0">
                <td colspan="4" class="empty-cell">尚無機關</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="admin-section xl:col-span-2">
        <div class="section-head">
          <h2 class="section-title">已封存機關</h2>
        </div>
        <p class="section-note">
          封存的機關無法登入，但已提出的議案保留原名。沒有議案紀錄的機關才能永久刪除。
        </p>
        <div class="table-wrap" role="region" aria-label="已封存機關" tabindex="0">
          <table class="admin-table admin-table-wide">
            <thead>
              <tr>
                <th>名稱</th>
                <th>團體 Email</th>
                <th>封存日期</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="agency in archivedAgencies" :key="agency.id" class="data-row">
                <td data-label="名稱">{{ agency.name }}</td>
                <td data-label="團體 Email">{{ agency.email ?? '未設定' }}</td>
                <td data-label="封存日期">{{ formatDate(fromSqlTimestamp(agency.archivedAt)) }}</td>
                <td data-label="操作">
                  <div class="row-actions">
                    <button
                      class="icon-action"
                      type="button"
                      :aria-label="`還原機關 ${agency.name}`"
                      :title="`還原機關 ${agency.name}`"
                      @click="setArchived('agencies', agency.id, agency.name, false)"
                    >
                      <ArrowUturnLeftIcon class="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      class="icon-action danger"
                      type="button"
                      :aria-label="`永久刪除機關 ${agency.name}`"
                      :title="`永久刪除機關 ${agency.name}`"
                      @click="deletePermanently('agencies', agency.id, agency.name, '機關')"
                    >
                      <TrashIcon class="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="!agenciesLoading && archivedAgencies.length === 0">
                <td colspan="4" class="empty-cell">尚無封存機關</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <div
      v-else-if="activeAdminTab === 'legislators'"
      role="tabpanel"
      aria-labelledby="admin-tab-legislators"
      class="grid gap-6"
    >
      <CommitteeAssignment
        v-if="assigningCommittees"
        ref="committeeAssignment"
        :committees="committees"
        :users="activeUsers"
        @saved="onCommitteeAssignmentSaved"
        @close="assigningCommittees = false"
      />
      <template v-else>
        <section class="admin-section">
          <div class="section-head">
            <h2 class="section-title">議員</h2>
            <button
              class="btn btn-secondary"
              type="button"
              :disabled="usersLoading || committeesLoading"
              @click="assigningCommittees = true"
            >
              委員會分配
            </button>
          </div>

          <form class="form-grid" @submit.prevent="submitUser">
            <label class="field">
              <span>姓名</span>
              <input v-model="userForm.name" required class="control" />
            </label>
            <label class="field">
              <span>Email</span>
              <input v-model="userForm.email" required type="email" class="control" />
            </label>
            <fieldset class="field md:col-span-2">
              <legend>所屬委員會（可複選）</legend>
              <div class="checkbox-list">
                <label v-for="committee in committees" :key="committee.id" class="checkbox-option">
                  <input
                    v-model="userForm.committeeIds"
                    type="checkbox"
                    :value="String(committee.id)"
                  />
                  {{ committee.name }}
                </label>
                <span v-if="!committeesLoading && committees.length === 0" class="checkbox-empty"
                  >尚無委員會</span
                >
              </div>
            </fieldset>
            <div class="form-actions">
              <button
                class="btn btn-primary w-28 justify-center"
                type="submit"
                :disabled="isSubmitting"
              >
                新增議員
              </button>
            </div>
          </form>

          <form class="form-grid bulk-user-form" @submit.prevent="submitBulkUsers">
            <div class="field md:col-span-2">
              <span>複製下方文字到 ChatGPT，即可輕鬆取得批次建立議員帳號所需的格式</span>
              <button
                class="bulk-prompt"
                type="button"
                title="點一下複製"
                @click="copyBulkUserPrompt"
              >
                {{ bulkUserPrompt }}
              </button>
            </div>
            <label class="field md:col-span-2">
              <span>批次名單</span>
              <textarea
                v-model="bulkUserForm.entries"
                v-auto-resize
                required
                rows="1"
                class="control auto-resize-textarea"
                placeholder="姓名<email>,姓名<email>"
              ></textarea>
            </label>
            <fieldset class="field md:col-span-2">
              <legend>所屬委員會（可複選）</legend>
              <div class="checkbox-list">
                <label v-for="committee in committees" :key="committee.id" class="checkbox-option">
                  <input
                    v-model="bulkUserForm.committeeIds"
                    type="checkbox"
                    :value="String(committee.id)"
                  />
                  {{ committee.name }}
                </label>
                <span v-if="!committeesLoading && committees.length === 0" class="checkbox-empty"
                  >尚無委員會</span
                >
              </div>
            </fieldset>
            <div class="form-actions md:col-span-2">
              <button class="btn btn-primary" type="submit" :disabled="isSubmitting">
                大量新增議員
              </button>
              <button class="btn btn-secondary" type="button" @click="resetBulkUserForm">
                清空
              </button>
            </div>
          </form>
        </section>

        <section class="admin-section">
          <div class="section-head">
            <h2 class="section-title">議員名單</h2>
          </div>
          <div class="table-wrap" role="region" aria-label="議員名單" tabindex="0">
            <table class="admin-table admin-table-wide">
              <thead>
                <tr>
                  <th>姓名</th>
                  <th>Email</th>
                  <th>委員會</th>
                  <th>帳號啟用</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="user in activeUsers" :key="user.id" class="data-row">
                  <td data-label="姓名">{{ user.name }}</td>
                  <td data-label="Email">{{ user.email }}</td>
                  <td data-label="委員會">{{ getCommitteeNames(user.committeeIds) }}</td>
                  <td data-label="帳號啟用">{{ user.hasPassword ? '已啟用' : '未啟用' }}</td>
                  <td data-label="操作">
                    <div class="row-actions">
                      <button
                        class="icon-action"
                        type="button"
                        :aria-label="`重寄歡迎信給 ${user.name}`"
                        :title="`重寄歡迎信給 ${user.name}`"
                        @click="resendWelcomeEmail(user)"
                      >
                        <EnvelopeIcon class="h-5 w-5" aria-hidden="true" />
                      </button>
                      <button
                        class="icon-action"
                        type="button"
                        :aria-label="`編輯議員 ${user.name}`"
                        :title="`編輯議員 ${user.name}`"
                        @click="editUser(user)"
                      >
                        <PencilIcon class="h-5 w-5" aria-hidden="true" />
                      </button>
                      <button
                        class="icon-action"
                        type="button"
                        :aria-label="`封存議員 ${user.name}`"
                        :title="`封存議員 ${user.name}`"
                        @click="setArchived('users', user.id, user.name, true)"
                      >
                        <ArchiveBoxArrowDownIcon class="h-5 w-5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
                <tr v-if="usersLoading">
                  <td colspan="5" class="loading-cell"><LoadingSpinner /></td>
                </tr>
                <tr v-else-if="activeUsers.length === 0">
                  <td colspan="5" class="empty-cell">尚無議員</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="admin-section">
          <div class="section-head">
            <h2 class="section-title">已封存議員</h2>
          </div>
          <p class="section-note">
            封存的議員無法登入，但提案與連署保留原名。沒有提案或連署紀錄的議員才能永久刪除。
          </p>
          <div class="table-wrap" role="region" aria-label="已封存議員" tabindex="0">
            <table class="admin-table admin-table-wide">
              <thead>
                <tr>
                  <th>姓名</th>
                  <th>Email</th>
                  <th>封存日期</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="user in archivedUsers" :key="user.id" class="data-row">
                  <td data-label="姓名">{{ user.name }}</td>
                  <td data-label="Email">{{ user.email }}</td>
                  <td data-label="封存日期">{{ formatDate(fromSqlTimestamp(user.archivedAt)) }}</td>
                  <td data-label="操作">
                    <div class="row-actions">
                      <button
                        class="icon-action"
                        type="button"
                        :aria-label="`還原議員 ${user.name}`"
                        :title="`還原議員 ${user.name}`"
                        @click="setArchived('users', user.id, user.name, false)"
                      >
                        <ArrowUturnLeftIcon class="h-5 w-5" aria-hidden="true" />
                      </button>
                      <button
                        class="icon-action danger"
                        type="button"
                        :aria-label="`永久刪除議員 ${user.name}`"
                        :title="`永久刪除議員 ${user.name}`"
                        @click="deletePermanently('users', user.id, user.name, '議員')"
                      >
                        <TrashIcon class="h-5 w-5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
                <tr v-if="!usersLoading && archivedUsers.length === 0">
                  <td colspan="4" class="empty-cell">尚無封存議員</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>

      <dialog
        ref="userEditDialog"
        class="edit-dialog"
        aria-labelledby="user-edit-title"
        @close="onUserEditClose"
      >
        <form class="form-grid" @submit="submitUserEdit">
          <h1 id="user-edit-title" class="section-title md:col-span-2">編輯議員</h1>
          <p v-if="userEditError" class="dialog-error md:col-span-2" role="alert">
            {{ userEditError }}
          </p>
          <label class="field">
            <span>姓名</span>
            <input v-model="userEditForm.name" required autofocus class="control" />
          </label>
          <label class="field">
            <span>Email</span>
            <input v-model="userEditForm.email" required type="email" class="control" />
          </label>
          <fieldset class="field md:col-span-2">
            <legend>所屬委員會（可複選）</legend>
            <div class="checkbox-list">
              <label v-for="committee in committees" :key="committee.id" class="checkbox-option">
                <input
                  v-model="userEditForm.committeeIds"
                  type="checkbox"
                  :value="String(committee.id)"
                />
                {{ committee.name }}
              </label>
              <span v-if="!committeesLoading && committees.length === 0" class="checkbox-empty"
                >尚無委員會</span
              >
            </div>
          </fieldset>
          <div class="form-actions md:col-span-2">
            <button
              class="btn btn-primary w-28 justify-center"
              type="submit"
              :disabled="isSubmitting"
            >
              儲存議員
            </button>
            <button class="btn btn-secondary" type="submit" formmethod="dialog" formnovalidate>
              取消
            </button>
          </div>
        </form>
      </dialog>
    </div>

    <div
      v-else-if="activeAdminTab === 'meetings'"
      role="tabpanel"
      aria-labelledby="admin-tab-meetings"
      class="w-full"
    >
      <section class="admin-section">
        <div class="section-head">
          <h2 class="section-title">會議控制台</h2>
        </div>

        <form class="form-grid" @submit.prevent="submitMeeting">
          <label class="field">
            <span>委員會</span>
            <select v-model="meetingForm.committeeId" class="control">
              <option value="">無（大會）</option>
              <option
                v-for="committee in committees"
                :key="committee.id"
                :value="String(committee.id)"
              >
                {{ committee.name }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>會期</span>
            <select v-model="meetingForm.session" required class="control">
              <option value="">請選擇</option>
              <option v-for="session in sessions" :key="session.id" :value="String(session.id)">
                {{ session.title }}
              </option>
            </select>
          </label>
          <label class="field">
            <span>會議名稱</span>
            <input v-model="meetingForm.title" required class="control" />
          </label>
          <label class="field">
            <span>會議地點</span>
            <input v-model="meetingForm.location" class="control" />
          </label>
          <label class="field">
            <span>線上會議連結（選填）</span>
            <input
              v-model="meetingForm.onlineMeetingUrl"
              type="text"
              inputmode="url"
              maxlength="2048"
              placeholder="https://meet.google.com/..."
              class="control"
            />
          </label>
          <label class="field">
            <span>會議時間</span>
            <div class="datetime-fields">
              <input
                v-model="meetingForm.meetingDate"
                required
                type="date"
                aria-label="會議日期"
                class="control"
              />
              <input
                v-model="meetingForm.meetingTime"
                required
                type="text"
                maxlength="5"
                pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]"
                placeholder="HH:mm"
                title="請以 24 小時制輸入時間，例如 14:30"
                aria-label="會議時間（24 小時制）"
                class="control"
              />
            </div>
          </label>
          <div class="form-actions">
            <button
              class="btn btn-primary w-28 justify-center"
              type="submit"
              :disabled="isSubmitting"
            >
              {{ editingMeetingId === null ? '新增會議' : '儲存會議' }}
            </button>
            <button
              v-if="editingMeetingId !== null"
              class="btn btn-secondary"
              type="button"
              @click="resetMeetingForm"
            >
              取消
            </button>
          </div>
        </form>

        <div class="table-wrap" role="region" aria-label="會議列表" tabindex="0">
          <table class="admin-table admin-table-wide">
            <thead>
              <tr>
                <th>會議</th>
                <th>委員會</th>
                <th>會期</th>
                <th>日期</th>
                <th>地點</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="meeting in meetings" :key="meeting.id" class="data-row">
                <td data-label="會議">{{ meeting.title }}</td>
                <td data-label="委員會">{{ meeting.meetingTypeName }}</td>
                <td data-label="會期">{{ formatSession(meeting.session) }}</td>
                <td data-label="日期">{{ formatDate(meeting.meetingDate) }}</td>
                <td data-label="地點">
                  {{ meeting.location || '未設定' }}
                  <a
                    v-if="onlineMeetingUrls.get(meeting.id)"
                    :href="onlineMeetingUrls.get(meeting.id)"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="block text-primary hover:underline"
                  >
                    線上會議連結
                  </a>
                </td>
                <td data-label="操作">
                  <div class="row-actions">
                    <button
                      class="icon-action"
                      type="button"
                      :aria-label="`編輯會議 ${meeting.title}`"
                      :title="`編輯會議 ${meeting.title}`"
                      @click="editMeeting(meeting)"
                    >
                      <PencilIcon class="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      class="icon-action danger"
                      type="button"
                      :aria-label="`刪除會議 ${meeting.title}`"
                      :title="`刪除會議 ${meeting.title}`"
                      @click="deleteResource('meetings', meeting.id, '會議')"
                    >
                      <TrashIcon class="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-if="meetingsLoading">
                <td colspan="7" class="loading-cell"><LoadingSpinner /></td>
              </tr>
              <tr v-else-if="meetings.length === 0">
                <td colspan="7" class="empty-cell">尚無會議</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
    <AgendaEditor
      v-else-if="activeAdminTab === 'agenda'"
      ref="agendaEditor"
      role="tabpanel"
      aria-labelledby="admin-tab-agenda"
      :meetings="meetings"
      class="w-full"
    />
    <MinutesEditor
      v-else-if="activeAdminTab === 'minutes'"
      ref="minutesEditor"
      role="tabpanel"
      aria-labelledby="admin-tab-minutes"
      :meetings="meetings"
      class="w-full"
    />
    <div v-else role="tabpanel" aria-labelledby="admin-tab-scheduling" class="w-full">
      <section class="admin-section">
        <div class="section-head flex-wrap">
          <h2 class="section-title">議案排入會議</h2>
          <button
            class="btn whitespace-nowrap"
            :class="unscheduledSnapshot ? 'btn-primary' : 'btn-secondary'"
            type="button"
            :aria-pressed="Boolean(unscheduledSnapshot)"
            :disabled="billsLoading"
            @click="toggleUnscheduledOnly"
          >
            篩選未排議案（{{ unscheduledCount }}）
          </button>
        </div>
        <div v-if="billsLoading" class="loading-cell"><LoadingSpinner /></div>
        <div v-else-if="visibleBills.length" class="schedule-list">
          <article v-for="bill in visibleBills" :key="bill.id" class="schedule-card">
            <div class="schedule-card-head">
              <div class="min-w-0">
                <h3 class="schedule-title">
                  <ProposalTypePill :proposal-type="bill.proposalType" class="shrink-0" />
                  <NuxtLink :to="`/proposals/${bill.id}`" class="text-button schedule-link">
                    {{ bill.subject }}
                  </NuxtLink>
                </h3>
                <p class="schedule-meta">
                  {{ formatSession(bill.session)
                  }}<template v-if="bill.committeeNames.length"
                    >／{{ bill.committeeNames.join('、') }}</template
                  >
                </p>
              </div>
            </div>

            <div class="schedule-details">
              <dl class="schedule-people">
                <div>
                  <dt class="schedule-label">提案人</dt>
                  <dd class="schedule-person">{{ bill.proposerName }}</dd>
                </div>
                <div>
                  <dt class="schedule-label">連署人</dt>
                  <dd class="schedule-person">
                    <NameList
                      v-if="confirmedCosponsorNames(bill).length"
                      :names="confirmedCosponsorNames(bill)"
                    />
                    <template v-else>無</template>
                  </dd>
                </div>
              </dl>

              <div v-if="meetingGroupsOf(bill).length" class="schedule-groups">
                <div
                  v-for="group in meetingGroupsOf(bill)"
                  :key="group.committeeId ?? 0"
                  role="group"
                  :aria-labelledby="`schedule-group-${bill.id}-${group.committeeId ?? 0}`"
                >
                  <h4
                    :id="`schedule-group-${bill.id}-${group.committeeId ?? 0}`"
                    class="schedule-label"
                  >
                    {{ group.name }}
                  </h4>
                  <div class="schedule-options">
                    <label
                      v-for="meeting in group.meetings"
                      :key="meeting.id"
                      class="schedule-option"
                    >
                      <input
                        type="checkbox"
                        :name="`meeting-${bill.id}`"
                        :value="meeting.id"
                        :checked="selectedMeetingIds(bill).includes(meeting.id)"
                        :disabled="scheduleStatus[bill.id]?.state === 'saving'"
                        @change="scheduleBill(bill, meeting.id, $event)"
                      />
                      <span class="min-w-0">
                        <span class="schedule-option-title">{{ meeting.title }}</span>
                        <span class="schedule-option-date">{{
                          formatDateTime(meeting.meetingDate)
                        }}</span>
                      </span>
                    </label>
                  </div>
                </div>
              </div>
              <div v-else>
                <h4 class="schedule-label">排入會議</h4>
                <p class="schedule-empty">沒有可排入的會議</p>
              </div>
            </div>

            <p
              v-if="scheduleStatus[bill.id]"
              class="schedule-status"
              :class="{ 'text-red-700': scheduleStatus[bill.id]?.state === 'error' }"
              :role="scheduleStatus[bill.id]?.state === 'error' ? 'alert' : 'status'"
            >
              {{ scheduleStatus[bill.id]?.message }}
            </p>
          </article>
        </div>
        <p v-else class="schedule-empty py-6 text-center">
          {{ unscheduledSnapshot ? '沒有未排入會議的議案' : '尚無議案' }}
        </p>
      </section>
    </div>
    <AppToast ref="toast" />
  </div>
</template>

<script setup lang="ts">
  import {
    ArchiveBoxArrowDownIcon,
    ArrowUturnLeftIcon,
    EnvelopeIcon,
    PencilIcon,
    TrashIcon,
  } from '@heroicons/vue/24/outline';
  import { vAutoResize } from '~/utils/autoResizeTextarea';
  import { computed, reactive, ref, watch, type Ref } from 'vue';
  import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router';
  import type {
    Agency,
    Bill,
    Committee,
    Meeting,
    MeetingOnlineLink,
    Session,
    User,
  } from '~~/shared/types/bill';
  import { formatTermLabel } from '~~/shared/utils/term';

  definePageMeta({
    title: '後台資料管理',
    middleware: ['secretariat'],
  });

  type ResourceType = 'sessions' | 'committees' | 'agencies' | 'users' | 'meetings';
  type AdminTab = 'reference' | 'legislators' | 'meetings' | 'scheduling' | 'agenda' | 'minutes';
  const tabOrder: AdminTab[] = [
    'meetings',
    'scheduling',
    'agenda',
    'minutes',
    'reference',
    'legislators',
  ];

  const toast = ref<{
    show: (message: string, tone?: 'info' | 'success' | 'error') => void;
    dismiss: () => void;
  } | null>(null);
  const isSubmitting = ref(false);
  const route = useRoute();
  const activeAdminTab = computed<AdminTab>(() =>
    tabOrder.includes(route.query.tab as AdminTab) ? (route.query.tab as AdminTab) : 'meetings',
  );
  const minutesEditor = ref<{ hasUnsavedChanges: () => boolean } | null>(null);
  const committeeAssignment = ref<{ hasUnsavedChanges: () => boolean } | null>(null);
  const assigningCommittees = ref(false);
  const agendaEditor = ref<{ savePendingChanges: () => Promise<boolean> } | null>(null);

  function setActiveAdminTab(tab: AdminTab) {
    if (tab !== activeAdminTab.value) {
      void navigateTo({ path: '/admin', query: { ...route.query, tab } });
    }
  }

  function onTabKeydown(event: KeyboardEvent) {
    const current = (event.currentTarget as HTMLElement).id.replace('admin-tab-', '') as AdminTab;
    const index = tabOrder.indexOf(current);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabOrder.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabOrder.length) % tabOrder.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabOrder.length - 1;
    else return;
    event.preventDefault();
    const tab = tabOrder[next];
    if (!tab) return;
    const button = document.getElementById(`admin-tab-${tab}`);
    button?.focus();
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function confirmUnsavedMinutes() {
    return (
      !minutesEditor.value?.hasUnsavedChanges() ||
      window.confirm('會議記錄尚未儲存，確定要離開嗎？')
    );
  }

  async function canLeaveAdminTab() {
    if (agendaEditor.value && !(await agendaEditor.value.savePendingChanges())) return false;
    if (
      committeeAssignment.value?.hasUnsavedChanges() &&
      !window.confirm('委員會分配尚未儲存，確定要離開嗎？')
    ) {
      return false;
    }
    if (!confirmUnsavedMinutes()) return false;
    assigningCommittees.value = false;
    return true;
  }

  async function onCommitteeAssignmentSaved() {
    assigningCommittees.value = false;
    toast.value?.show('已儲存委員會分配', 'success');
    await refreshAll();
  }

  onBeforeRouteUpdate(async (to, from) => {
    if (to.query.tab !== from.query.tab && !(await canLeaveAdminTab())) return false;
  });
  onBeforeRouteLeave(async () => {
    if (!(await canLeaveAdminTab())) return false;
  });
  const editingCommitteeId = ref<number | null>(null);
  const editingAgencyId = ref<number | null>(null);
  const editingUserId = ref<number | null>(null);
  const userEditDialog = ref<HTMLDialogElement | null>(null);
  const userEditError = ref('');
  const editingMeetingId = ref<number | null>(null);
  const billMeetingSelection = reactive<Record<number, number[]>>({});
  const scheduleStatus = reactive<
    Record<number, { state: 'saving' | 'saved' | 'error'; message: string }>
  >({});

  const committeeForm = reactive({ name: '' });
  const agencyForm = reactive({ name: '', email: '' });

  const userForm = reactive({
    name: '',
    email: '',
    committeeIds: [] as string[],
  });

  const userEditForm = reactive({
    name: '',
    email: '',
    committeeIds: [] as string[],
  });

  const bulkUserForm = reactive({
    entries: '',
    committeeIds: [] as string[],
  });

  const bulkUserPrompt =
    '把我接下來提供的議員名單整理成一行文字，每位議員的格式為「姓名<email>」，議員之間以半形逗號「,」分隔，不要加入換行、編號或其他說明。學號信箱的規範是：學號@g.nccu.edu.tw，不要預設學號格式。範例：王小明<114999999@g.nccu.edu.tw>,李小華<114999990@g.nccu.edu.tw>';

  function copyBulkUserPrompt() {
    navigator.clipboard
      .writeText(bulkUserPrompt)
      .then(() => toast.value?.show('已複製到剪貼簿', 'success'))
      .catch(() => toast.value?.show('複製失敗，請手動複製。', 'error'));
  }

  const meetingForm = reactive({
    committeeId: '',
    session: '',
    title: '',
    location: '',
    onlineMeetingUrl: '',
    meetingDate: '',
    meetingTime: '',
  });

  const {
    data: sessionsData,
    status: sessionsStatus,
    refresh: refreshSessions,
  } = useRevalidatingFetch<Session[]>('/api/sessions');
  const {
    data: committeesData,
    status: committeesStatus,
    refresh: refreshCommittees,
  } = useRevalidatingFetch<Committee[]>('/api/committees');
  const {
    data: agenciesData,
    status: agenciesStatus,
    refresh: refreshAgencies,
  } = useRevalidatingFetch<Agency[]>('/api/agencies');
  const {
    data: usersData,
    status: usersStatus,
    refresh: refreshUsers,
  } = useRevalidatingFetch<User[]>('/api/users');
  const {
    data: meetingsData,
    status: meetingsStatus,
    refresh: refreshMeetings,
  } = useRevalidatingFetch<Meeting[]>('/api/meetings');
  // Public meeting reads leave out online links; they come from this logged-in endpoint instead.
  const { data: onlineLinksData, refresh: refreshOnlineLinks } = useRevalidatingFetch<
    MeetingOnlineLink[]
  >('/api/meetings/online-links');
  const onlineMeetingUrls = computed(
    () =>
      new Map((onlineLinksData.value ?? []).map((link) => [link.meetingId, link.onlineMeetingUrl])),
  );
  const { data: billsData, status: billsStatus } = useRevalidatingFetch<Bill[]>('/api/bills');
  // A card shows its spinner only until its first data arrives; background refreshes keep the rows.
  const isFirstLoad = (data: Ref<unknown>, status: Ref<string>) =>
    computed(() => data.value === undefined && status.value !== 'error');
  const sessionsLoading = isFirstLoad(sessionsData, sessionsStatus);
  const committeesLoading = isFirstLoad(committeesData, committeesStatus);
  const agenciesLoading = isFirstLoad(agenciesData, agenciesStatus);
  const usersLoading = isFirstLoad(usersData, usersStatus);
  const meetingsLoading = isFirstLoad(meetingsData, meetingsStatus);
  const billsLoading = isFirstLoad(billsData, billsStatus);

  const sessions = computed(() => sessionsData.value ?? []);
  const committees = computed(() => committeesData.value ?? []);
  const agencies = computed(() => agenciesData.value ?? []);
  const activeAgencies = computed(() => agencies.value.filter((agency) => !agency.archivedAt));
  const archivedAgencies = computed(() => agencies.value.filter((agency) => agency.archivedAt));
  const users = computed(() => usersData.value ?? []);
  const activeUsers = computed(() => users.value.filter((user) => !user.archivedAt));
  const archivedUsers = computed(() => users.value.filter((user) => user.archivedAt));
  const meetings = computed(() => meetingsData.value ?? []);
  const bills = computed(() => billsData.value ?? []);
  const sortedBills = computed(() =>
    [...bills.value].sort(
      (a, b) => Number(Boolean(a.meetings.length)) - Number(Boolean(b.meetings.length)),
    ),
  );

  watch(
    bills,
    (items) => {
      for (const bill of items) {
        if (scheduleStatus[bill.id]?.state === 'saving') continue;
        billMeetingSelection[bill.id] = bill.meetings.map((meeting) => meeting.id);
      }
    },
    { immediate: true },
  );

  // A proposal can go to any meeting of its session, grouped as 大會 then each committee.
  const meetingGroupsBySession = computed(() => {
    const bySession = new Map<
      number,
      Map<number | null, { committeeId: number | null; name: string; meetings: Meeting[] }>
    >();
    for (const meeting of meetings.value) {
      const groups = bySession.get(meeting.session) ?? new Map();
      bySession.set(meeting.session, groups);
      const group = groups.get(meeting.committeeId) ?? {
        committeeId: meeting.committeeId,
        name: meeting.committeeId === null ? '大會' : (meeting.committeeName ?? ''),
        meetings: [],
      };
      groups.set(meeting.committeeId, group);
      group.meetings.push(meeting);
    }
    return new Map(
      [...bySession].map(([session, groups]) => [
        session,
        [...groups.values()].sort((a, b) => (a.committeeId ?? 0) - (b.committeeId ?? 0)),
      ]),
    );
  });

  // The server renders before the watch above fills the selection, so fall back to what is saved.
  function selectedMeetingIds(bill: Bill) {
    return billMeetingSelection[bill.id] ?? bill.meetings.map((meeting) => meeting.id);
  }

  function meetingGroupsOf(bill: Bill) {
    return meetingGroupsBySession.value.get(bill.session) ?? [];
  }

  // Taken when the filter is turned on, so a proposal scheduled while filtering stays in view.
  const unscheduledSnapshot = ref<Set<number> | null>(null);
  const unscheduledCount = computed(
    () => bills.value.filter((bill) => !bill.meetings.length).length,
  );
  const visibleBills = computed(() =>
    unscheduledSnapshot.value
      ? sortedBills.value.filter((bill) => unscheduledSnapshot.value?.has(bill.id))
      : sortedBills.value,
  );

  function toggleUnscheduledOnly() {
    unscheduledSnapshot.value = unscheduledSnapshot.value
      ? null
      : new Set(bills.value.filter((bill) => !bill.meetings.length).map((bill) => bill.id));
  }

  function confirmedCosponsorNames(bill: Bill) {
    return bill.cosponsors.flatMap((cosponsor) => (cosponsor.userName ? [cosponsor.userName] : []));
  }

  async function scheduleBill(bill: Bill, meetingId: number, event: Event) {
    const previousIds = bill.meetings.map((meeting) => meeting.id);
    const checked = (event.target as HTMLInputElement).checked;
    const meetingIds = checked
      ? [...(billMeetingSelection[bill.id] ?? previousIds), meetingId]
      : (billMeetingSelection[bill.id] ?? previousIds).filter((id) => id !== meetingId);
    billMeetingSelection[bill.id] = meetingIds;
    scheduleStatus[bill.id] = { state: 'saving', message: '儲存中…' };

    try {
      const response = await fetch(`/api/proposals/${bill.id}/meeting`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meetingIds }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.message || result?.statusMessage || '儲存失敗');

      billsData.value = billsData.value?.map((item) =>
        item.id === bill.id ? (result as Bill) : item,
      );
      scheduleStatus[bill.id] = { state: 'saved', message: '已儲存' };
    } catch (error) {
      billMeetingSelection[bill.id] = previousIds;
      const message = error instanceof Error ? error.message : '請稍後再試';
      scheduleStatus[bill.id] = {
        state: 'error',
        message: `儲存失敗：${message}`,
      };
    }
  }

  function showError(message: string) {
    toast.value?.show(message, 'error');
  }

  async function requestJson<T>(
    url: string,
    method: string,
    body?: unknown,
    onError: (message: string) => void = showError,
  ): Promise<T | null> {
    toast.value?.dismiss();
    isSubmitting.value = true;

    try {
      const response = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.message || data?.statusMessage || '操作失敗');
      }

      return data as T;
    } catch (error) {
      onError(error instanceof Error ? error.message : '操作失敗');
      return null;
    } finally {
      isSubmitting.value = false;
    }
  }

  async function refreshAll() {
    // Public pages reuse their loaded sessions and committees; drop them so they refetch.
    clearNuxtData(['sessions', 'committees']);
    await Promise.all([
      refreshSessions(),
      refreshCommittees(),
      refreshAgencies(),
      refreshUsers(),
      refreshMeetings(),
      refreshOnlineLinks(),
    ]);
  }

  async function addSession() {
    const result = await requestJson<Session>('/api/sessions', 'POST', {});
    if (!result) return;

    toast.value?.show(`已新增${result.title}`, 'success');
    await refreshAll();
  }

  async function submitCommittee() {
    const payload = { name: committeeForm.name.trim() };
    const url =
      editingCommitteeId.value === null
        ? '/api/committees'
        : `/api/committees/${editingCommitteeId.value}`;
    const method = editingCommitteeId.value === null ? 'POST' : 'PUT';
    const result = await requestJson<Committee>(url, method, payload);
    if (!result) return;

    resetCommitteeForm();
    toast.value?.show(method === 'POST' ? '已新增委員會' : '已更新委員會', 'success');
    await refreshAll();
  }

  async function submitAgency() {
    const payload = { name: agencyForm.name.trim(), email: agencyForm.email.trim() };
    const url =
      editingAgencyId.value === null ? '/api/agencies' : `/api/agencies/${editingAgencyId.value}`;
    const method = editingAgencyId.value === null ? 'POST' : 'PUT';
    const result = await requestJson<Agency & { welcomeEmailFailed?: boolean }>(
      url,
      method,
      payload,
    );
    if (!result) return;

    resetAgencyForm();
    if (result.welcomeEmailFailed) {
      showError('已新增機關，但歡迎信寄送失敗，請稍後在機關列表重寄。');
    } else {
      toast.value?.show(method === 'POST' ? '已新增機關並寄出歡迎信' : '已更新機關', 'success');
    }
    await refreshAll();
  }

  async function submitUser() {
    const payload = {
      name: userForm.name.trim(),
      email: userForm.email.trim(),
      committeeIds: userForm.committeeIds.map(Number),
    };
    const result = await requestJson<User & { welcomeEmailFailed?: boolean }>(
      '/api/users',
      'POST',
      payload,
    );
    if (!result) return;

    resetUserForm();
    if (result.welcomeEmailFailed) {
      showError('已新增議員，但歡迎信寄送失敗，請稍後在議員名單重寄。');
    } else {
      toast.value?.show('已新增議員並寄出歡迎信', 'success');
    }
    await refreshAll();
  }

  // 取消 submits with formmethod="dialog", which closes the dialog natively; only 儲存 saves.
  async function submitUserEdit(event: Event) {
    const submitter = (event as SubmitEvent).submitter as HTMLButtonElement | null;
    if (submitter?.formMethod === 'dialog') return;
    event.preventDefault();
    if (editingUserId.value === null) return;

    const payload = {
      name: userEditForm.name.trim(),
      email: userEditForm.email.trim(),
      committeeIds: userEditForm.committeeIds.map(Number),
    };
    userEditError.value = '';
    // A toast would sit behind the modal, so the error is shown inside it instead.
    const result = await requestJson<User>(
      `/api/users/${editingUserId.value}`,
      'PUT',
      payload,
      (message) => (userEditError.value = message),
    );
    if (!result) return;

    userEditDialog.value?.close();
    toast.value?.show('已更新議員', 'success');
    await refreshAll();
  }

  function onUserEditClose() {
    editingUserId.value = null;
    userEditError.value = '';
  }

  async function submitBulkUsers() {
    const payload = {
      entries: bulkUserForm.entries.trim(),
      committeeIds: bulkUserForm.committeeIds.map(Number),
    };
    const result = await requestJson<{ users: User[]; welcomeEmailFailed: string[] }>(
      '/api/users/bulk',
      'POST',
      payload,
    );
    if (!result) return;

    resetBulkUserForm();
    if (result.welcomeEmailFailed.length) {
      showError(
        `已新增 ${result.users.length} 位議員，但以下信箱的歡迎信寄送失敗，請稍後在議員名單重寄：${result.welcomeEmailFailed.join('、')}`,
      );
    } else {
      toast.value?.show(`已新增 ${result.users.length} 位議員並寄出歡迎信`, 'success');
    }
    await refreshAll();
  }

  // Takes a person or an agency's account.
  async function resendWelcomeEmail(user: Pick<User, 'id' | 'name' | 'hasPassword'>) {
    const prompt = user.hasPassword
      ? `${user.name} 的帳號已啟用。仍要重寄歡迎信嗎？信中連結可用來重設密碼。`
      : `確定要重寄歡迎信給 ${user.name} 嗎？`;
    if (typeof window !== 'undefined' && !window.confirm(prompt)) return;

    const result = await requestJson<{ sent: boolean }>(
      `/api/users/${user.id}/welcome`,
      'POST',
      {},
    );
    if (!result) return;

    toast.value?.show(`已重寄歡迎信給 ${user.name}`, 'success');
  }

  async function submitMeeting() {
    const payload = {
      committeeId: meetingForm.committeeId ? Number(meetingForm.committeeId) : null,
      session: Number(meetingForm.session),
      title: meetingForm.title.trim(),
      location: meetingForm.location.trim(),
      onlineMeetingUrl: meetingForm.onlineMeetingUrl.trim(),
      meetingDate: toIsoString(meetingForm.meetingDate, meetingForm.meetingTime),
    };
    const url =
      editingMeetingId.value === null ? '/api/meetings' : `/api/meetings/${editingMeetingId.value}`;
    const method = editingMeetingId.value === null ? 'POST' : 'PUT';
    const result = await requestJson<Meeting>(url, method, payload);
    if (!result) return;

    resetMeetingForm();
    toast.value?.show(method === 'POST' ? '已新增會議' : '已更新會議', 'success');
    await refreshAll();
  }

  function editCommittee(committee: Committee) {
    editingCommitteeId.value = committee.id;
    committeeForm.name = committee.name;
  }

  function editAgency(agency: Agency) {
    editingAgencyId.value = agency.id;
    agencyForm.name = agency.name;
    agencyForm.email = agency.email ?? '';
  }

  function editUser(user: User) {
    editingUserId.value = user.id;
    userEditForm.name = user.name;
    userEditForm.email = user.email;
    userEditForm.committeeIds = user.committeeIds.map(String);
    userEditError.value = '';
    userEditDialog.value?.showModal();
  }

  async function editMeeting(meeting: Meeting) {
    // Saving sends the whole form, so an empty link field would erase a link that has not loaded.
    if (meeting.hasOnlineMeeting && !onlineMeetingUrls.value.has(meeting.id)) {
      await refreshOnlineLinks();
      if (!onlineMeetingUrls.value.has(meeting.id)) {
        showError('無法載入線上會議連結，請重新整理後再編輯');
        return;
      }
    }
    editingMeetingId.value = meeting.id;
    meetingForm.committeeId = meeting.committeeId ? String(meeting.committeeId) : '';
    meetingForm.session = String(meeting.session);
    meetingForm.title = meeting.title;
    meetingForm.location = meeting.location;
    meetingForm.onlineMeetingUrl = onlineMeetingUrls.value.get(meeting.id) ?? '';
    const meetingDateTime = toDateTimeInput(meeting.meetingDate);
    meetingForm.meetingDate = meetingDateTime.slice(0, 10);
    meetingForm.meetingTime = meetingDateTime.slice(11, 16);
  }

  async function deleteResource(type: ResourceType, id: number, label: string) {
    if (typeof window !== 'undefined' && !window.confirm(`確定要刪除這筆${label}資料嗎？`)) {
      return;
    }

    const result = await requestJson<{ success: boolean }>(`/api/${type}/${id}`, 'DELETE');
    if (!result) return;

    clearEditingState(type, id);
    toast.value?.show(`已刪除${label}`, 'success');
    await refreshAll();
  }

  async function setArchived(
    type: 'users' | 'agencies',
    id: number,
    name: string,
    archived: boolean,
  ) {
    const label = type === 'users' ? '議員' : '機關';
    const prompt = archived
      ? `確定要封存${label}「${name}」嗎？封存後無法登入，但提案與連署紀錄會保留。`
      : `確定要還原${label}「${name}」嗎？還原後可再次登入。`;
    if (typeof window !== 'undefined' && !window.confirm(prompt)) return;

    const action = archived ? 'archive' : 'restore';
    const result = await requestJson<unknown>(`/api/${type}/${id}/${action}`, 'POST', {});
    if (!result) return;

    if (archived) clearEditingState(type, id);
    toast.value?.show(`已${archived ? '封存' : '還原'}${label}「${name}」`, 'success');
    await refreshAll();
  }

  async function deletePermanently(
    type: 'users' | 'agencies',
    id: number,
    name: string,
    label: string,
  ) {
    const prompt = `確定要永久刪除${label}「${name}」嗎？此操作無法復原。`;
    if (typeof window !== 'undefined' && !window.confirm(prompt)) return;

    const result = await requestJson<{ success: boolean }>(`/api/${type}/${id}`, 'DELETE');
    if (!result) return;

    toast.value?.show(`已永久刪除${label}「${name}」`, 'success');
    await refreshAll();
  }

  // SQLite's CURRENT_TIMESTAMP is UTC without a zone marker, which browsers read inconsistently.
  function fromSqlTimestamp(value: string | null) {
    return value ? `${value.replace(' ', 'T')}Z` : null;
  }

  function clearEditingState(type: ResourceType, id: number) {
    if (type === 'committees' && editingCommitteeId.value === id) resetCommitteeForm();
    if (type === 'agencies' && editingAgencyId.value === id) resetAgencyForm();
    if (type === 'meetings' && editingMeetingId.value === id) resetMeetingForm();
  }

  function resetCommitteeForm() {
    editingCommitteeId.value = null;
    committeeForm.name = '';
  }

  function resetAgencyForm() {
    editingAgencyId.value = null;
    agencyForm.name = '';
    agencyForm.email = '';
  }

  function resetUserForm() {
    userForm.name = '';
    userForm.email = '';
    userForm.committeeIds = [];
  }

  function resetBulkUserForm() {
    bulkUserForm.entries = '';
    bulkUserForm.committeeIds = [];
  }

  function resetMeetingForm() {
    editingMeetingId.value = null;
    meetingForm.committeeId = '';
    meetingForm.session = '';
    meetingForm.title = '';
    meetingForm.location = '';
    meetingForm.onlineMeetingUrl = '';
    meetingForm.meetingDate = '';
    meetingForm.meetingTime = '';
  }

  function toIsoString(datePart: string, timePart: string) {
    if (!datePart || !timePart) return '';
    const value = `${datePart}T${timePart}`;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toISOString();
  }

  function toDateTimeInput(value?: string | null) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value.slice(0, 16);
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return localDate.toISOString().slice(0, 16);
  }

  function formatDate(value?: string | null) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString('zh-TW', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  }

  function formatDateTime(value?: string | null) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString('zh-TW', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  }

  function formatRange(startsAt?: string | null, endsAt?: string | null) {
    const start = formatDate(startsAt);
    const end = formatDate(endsAt);
    if (start && end) return `${start} 至 ${end}`;
    return start || end || '未設定';
  }

  function isFutureSession(session: Session) {
    if (!session.startsAt) return false;
    return session.startsAt.slice(0, 10) > getTaipeiDateString();
  }

  function getTaipeiDateString() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());

    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  }

  function formatSession(session: number) {
    return sessions.value.find((item) => item.id === session)?.title ?? formatTermLabel(session);
  }

  function getCommitteeName(id: number | null) {
    if (!id) return '無（大會）';
    return committees.value.find((committee) => committee.id === id)?.name ?? '未設定';
  }

  function getCommitteeNames(ids: number[]) {
    if (!ids.length) return '無';
    return ids.map(getCommitteeName).join('、');
  }
</script>

<style scoped>
  .admin-tabs {
    display: flex;
    gap: 0.35rem;
    margin-bottom: 1.25rem;
    border: 1px solid #dcdce2;
    border-radius: 8px;
    background: #f5f5f7;
    padding: 0.25rem;
    overflow-x: auto;
  }

  .admin-tab {
    position: relative;
    flex: none;
    border-radius: 6px;
    padding: 0.55rem 0.9rem;
    color: #5a5a70;
    font-size: 0.9rem;
    font-weight: 900;
    transition:
      background-color 0.16s ease,
      color 0.16s ease,
      box-shadow 0.16s ease;
  }

  .admin-tab.active {
    background: #fff;
    color: #12122b;
    box-shadow: 0 6px 18px rgba(0, 0, 36, 0.08);
  }

  .admin-tab.active::after {
    content: '';
    position: absolute;
    inset: auto 0 0;
    border-bottom: 3px solid currentColor;
  }

  .admin-tab:focus-visible {
    outline: 2px solid var(--sc-focus-ring);
    outline-offset: -2px;
  }

  @media (min-width: 768px) {
    .admin-tabs {
      justify-content: flex-start;
    }

    .admin-tab {
      min-width: 8rem;
    }
  }

  .admin-section {
    min-width: 0;
    border: 1px solid #dcdce2;
    border-radius: 8px;
    background: #fff;
    padding: 1.25rem;
    box-shadow: 0 10px 32px rgba(0, 0, 36, 0.05);
  }

  .schedule-list {
    display: grid;
    gap: 0.875rem;
  }

  .schedule-card {
    min-width: 0;
    border: 1px solid #dcdce2;
    border-radius: 8px;
    padding: 1rem;
  }

  .schedule-card-head,
  .schedule-title {
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
  }

  .schedule-title {
    flex-wrap: wrap;
    align-items: center;
  }

  .schedule-link {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 1rem;
    line-height: 1.5;
  }

  .schedule-meta,
  .schedule-empty,
  .schedule-option-date {
    color: #5a5a70;
    font-size: 0.875rem;
  }

  .schedule-meta {
    margin-top: 0.4rem;
  }

  .schedule-details {
    display: grid;
    gap: 1rem;
    margin-top: 1rem;
  }

  .schedule-label {
    margin-bottom: 0.5rem;
    color: #5a5a70;
    font-size: 0.75rem;
    font-weight: 900;
  }

  .schedule-people {
    display: grid;
    gap: 0.875rem;
  }

  .schedule-person {
    overflow-wrap: anywhere;
    font-size: 0.875rem;
    font-weight: 700;
  }

  .schedule-groups {
    display: grid;
    gap: 1rem;
  }

  .schedule-options {
    display: grid;
    gap: 0.5rem;
  }

  .schedule-option {
    display: flex;
    min-width: 0;
    align-items: flex-start;
    gap: 0.65rem;
    border: 1px solid #dcdce2;
    border-radius: 8px;
    padding: 0.65rem;
    cursor: pointer;
  }

  .schedule-option:has(input:checked) {
    border-color: #000024;
    background: #f5f5f7;
  }

  .schedule-option:has(input:focus-visible) {
    outline: 2px solid var(--sc-focus-ring);
    outline-offset: 2px;
  }

  .schedule-option input:focus-visible {
    outline: none;
  }

  .schedule-option input {
    flex: none;
    width: 1.1rem;
    height: 1.1rem;
    margin-top: 0.15rem;
    accent-color: #000024;
  }

  .schedule-option-title,
  .schedule-option-date {
    display: block;
    overflow-wrap: anywhere;
  }

  .schedule-option-title {
    color: #12122b;
    font-size: 0.875rem;
    font-weight: 750;
  }

  .schedule-option:has(input:disabled) {
    cursor: wait;
    opacity: 0.65;
  }

  .schedule-status {
    margin-top: 0.75rem;
    font-size: 0.875rem;
    font-weight: 700;
  }

  @media (min-width: 768px) {
    .schedule-details {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
      gap: 1.5rem;
    }
  }

  @media (min-width: 1024px) {
    .schedule-options {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .section-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1rem;
    border-bottom: 1px solid #dcdce2;
    padding-bottom: 0.75rem;
  }

  .section-title {
    color: #12122b;
    font-size: 1.25rem;
    font-weight: 900;
  }

  .section-note {
    margin-bottom: 1rem;
    color: #5a5a70;
    font-size: 0.875rem;
    font-weight: 650;
  }

  .edit-dialog {
    inline-size: min(48rem, 100% - 2rem);
    max-block-size: calc(100dvb - 2rem);
    border: 0;
    border-radius: 12px;
    padding: 1.5rem;
    color: #12122b;
  }

  /* Keeps scrolling inside the dialog or over its backdrop from moving the page behind it. */
  .edit-dialog:modal {
    overscroll-behavior: contain;
  }

  .edit-dialog::backdrop {
    overflow: hidden;
    overscroll-behavior: contain;
    background: rgb(18 18 43 / 0.45);
  }

  .dialog-error {
    border: 1px solid #fecaca;
    border-radius: 8px;
    background: #fef2f2;
    padding: 0.75rem 1rem;
    color: #b91c1c;
    font-size: 0.875rem;
    font-weight: 700;
  }

  .form-grid {
    display: grid;
    grid-template-columns: repeat(1, minmax(0, 1fr));
    gap: 1rem;
  }

  @media (min-width: 768px) {
    .form-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    color: #12122b;
    font-size: 0.875rem;
    font-weight: 800;
  }

  .datetime-fields {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 6.5rem;
    gap: 0.5rem;
  }

  .datetime-fields .control {
    min-width: 0;
  }

  .control {
    width: 100%;
    border: 1px solid #dcdce2;
    border-radius: 8px;
    background: #fff;
    padding: 0.6rem 0.75rem;
    color: #12122b;
    font-size: 0.925rem;
    font-weight: 650;
  }

  .control:disabled {
    background: #f5f5f7;
    color: #5a5a70;
  }

  /* Options flow into as many columns as fit, so the list never needs its own scrollbar. */
  .checkbox-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(12rem, 100%), 1fr));
    gap: 0.45rem 1rem;
    border: 1px solid #dcdce2;
    border-radius: 8px;
    background: #fff;
    padding: 0.65rem 0.75rem;
  }

  .checkbox-list.disabled {
    background: #f5f5f7;
    color: #5a5a70;
  }

  .checkbox-option {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: #12122b;
    font-size: 0.9rem;
    font-weight: 750;
  }

  .checkbox-option input {
    width: 1rem;
    height: 1rem;
    accent-color: #e60012;
  }

  .checkbox-option:has(input:disabled) {
    color: #8a8a9a;
  }

  .checkbox-empty {
    color: #5a5a70;
    font-size: 0.875rem;
    font-weight: 750;
  }

  .form-actions {
    display: flex;
    align-self: end;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .bulk-user-form {
    margin-top: 1.25rem;
    border-top: 1px solid #ececf0;
    padding-top: 1.25rem;
  }

  .bulk-prompt {
    border: 1px dashed #dcdce2;
    border-radius: 8px;
    background: #f7f7f9;
    padding: 0.6rem 0.75rem;
    color: #4a4a5e;
    font-size: 0.875rem;
    font-weight: 500;
    line-height: 1.6;
    text-align: left;
    cursor: copy;
  }

  .bulk-prompt:hover {
    border-color: #b8b8c4;
    background: #f0f0f3;
  }

  .table-wrap {
    margin-top: 1.25rem;
    overflow-x: auto;
  }

  .admin-table {
    width: 100%;
    border-collapse: collapse;
  }

  .admin-table-wide {
    min-width: 620px;
  }

  .admin-table th {
    border-bottom: 1px solid #dcdce2;
    background: #f5f5f7;
    padding: 0.7rem 0.75rem;
    text-align: left;
    color: #12122b;
    font-size: 0.75rem;
    font-weight: 900;
  }

  .admin-table td {
    border-bottom: 1px solid #ececf0;
    padding: 0.75rem;
    color: #12122b;
    font-size: 0.875rem;
    font-weight: 650;
    vertical-align: top;
  }

  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .icon-action {
    display: inline-flex;
    min-width: 2.5rem;
    min-height: 2.5rem;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    color: #000024;
  }

  .icon-action:hover {
    background: #f5f5f7;
  }

  .icon-action.danger {
    color: #c40010;
  }

  .icon-action.danger:hover {
    background: #fff0f1;
  }

  @media (forced-colors: active) {
    .admin-tab:focus-visible,
    .schedule-option:has(input:focus-visible) {
      outline-color: Highlight;
    }
  }

  @media (pointer: coarse) {
    .icon-action {
      min-width: 3rem;
      min-height: 3rem;
    }

    .checkbox-option {
      min-height: 2.75rem;
    }
  }

  .text-button {
    color: #000024;
    font-size: 0.875rem;
    font-weight: 900;
    text-decoration: underline;
    text-underline-offset: 4px;
  }

  .text-button.danger {
    color: #e60012;
  }

  .empty-cell {
    color: #5a5a70 !important;
    text-align: center;
  }

  .loading-cell {
    padding: 1.5rem 0;
    text-align: center;
  }

  @media (max-width: 639px) {
    .admin-tabs {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      overflow: visible;
    }

    .admin-tab {
      min-width: 0;
      min-height: 2.75rem;
      padding: 0.55rem 0.35rem;
      text-align: center;
    }

    /* Only a last tab left alone on its row spans it. */
    .admin-tab:last-child:nth-child(odd) {
      grid-column: 1 / -1;
    }

    .admin-section {
      padding: 1rem;
    }

    .control {
      font-size: 1rem;
    }

    .table-wrap {
      overflow: visible;
    }

    .admin-table,
    .admin-table tbody,
    .admin-table tr {
      display: block;
      width: 100%;
      min-width: 0;
    }

    .admin-table thead {
      display: none;
    }

    .admin-table .data-row {
      margin-bottom: 0.75rem;
      overflow: hidden;
      border: 1px solid #dcdce2;
      border-radius: 8px;
    }

    .admin-table .data-row:last-child {
      margin-bottom: 0;
    }

    .admin-table .data-row td {
      display: grid;
      grid-template-columns: 4.5rem minmax(0, 1fr);
      gap: 0.5rem;
      align-items: start;
      padding: 0.65rem 0.75rem;
      overflow-wrap: anywhere;
    }

    .admin-table .data-row td:last-child {
      border-bottom: 0;
    }

    .admin-table .data-row td:first-child {
      background: #f5f5f7;
      font-weight: 850;
    }

    .admin-table .data-row td::before {
      content: attr(data-label);
      color: #5a5a70;
      font-size: 0.75rem;
      font-weight: 900;
    }

    .admin-table .data-row td[data-label='操作'] {
      align-items: center;
    }

    .admin-table .data-row td[data-label='操作']:empty {
      display: none;
    }

    .admin-table .row-actions {
      gap: 0.5rem;
    }

    .admin-table tbody tr:not(.data-row) td {
      display: block;
      border: 0;
    }
  }
</style>
