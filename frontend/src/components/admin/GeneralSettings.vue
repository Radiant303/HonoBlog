<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { languages } from '../../common/i18n';
import { computed } from 'vue';
import AdminImage from './AdminImage.vue';
import type { SiteConfiguration } from '../../common/management';
import { defaultAvatarUrl, heroDefaults } from '../../common/site';
import TimeRange from './TimeRange.vue';
import AdminSelect from './AdminSelect.vue';
import SignatureEditor from './SignatureEditor.vue';
import { beijingDateTime, parseBeijingDateTime } from '../../utils/siteTime';
const props = defineProps<{ section:string; busy:boolean }>();
const form = defineModel<SiteConfiguration['settings']>();
const colors = ['random','#F55555','#0396FF','#FB7287','#F072B6','#9F44D3','#32CCBC'];
const localDate = computed({
  get:()=>{
    if (!form.value) return '';
    const date = new Date(form.value.startTime);
    return Number.isNaN(+date) ? '' : beijingDateTime(date);
  },
  set:(input:string)=> { if (form.value) form.value.startTime=input ? parseBeijingDateTime(input).toISOString() : ''; },
});
</script>
<template>
  <fieldset class="general settings-fields" :disabled="!form || props.busy">
    <div v-if="section==='basic'">
      <section class="settings-section">
        <h2>{{ t.siteInfo }}</h2>
        <div class="form-grid">
          <label class="form-group">{{ t.siteName }}
            <input v-if="form" id="site-title" v-model="form.title" class="form-control" maxlength="80" required>
            <span v-else class="skeleton-block control" />
          </label>
          <label class="form-group">{{ t.siteUrl }}
            <input v-if="form" v-model="form.url" class="form-control" type="url" :placeholder="t.defaultDomain">
            <span v-else class="skeleton-block control" />
          </label>
        </div>
        <label class="form-group">{{ t.description }}
          <textarea v-if="form" v-model="form.description" class="form-textarea" rows="3" maxlength="2000"/>
          <span v-else class="skeleton-block multiline" />
        </label>
        <div class="form-grid">
          <div class="form-group"><label for="site-language">{{ t.language }}</label>
            <AdminSelect v-if="form" id="site-language" v-model="form.language" :label="t.language" :options="languages" />
            <span v-else class="skeleton-block control" />
          </div>
          <label class="form-group">{{ t.pageSize }}
            <input v-if="form" v-model.number="form.pageSize" class="form-control" type="number" min="1" max="50" required>
            <span v-else class="skeleton-block control" />
          </label>
        </div>
      </section>
      <section class="settings-section">
        <h2>{{ t.authorInfo }}</h2>
        <div class="form-grid">
          <label class="form-group">{{ t.authorName }}
            <input v-if="form" id="author-name" v-model="form.author" class="form-control" maxlength="40" required>
            <span v-else class="skeleton-block control" />
          </label>
          <label class="form-group">Twitter ID
            <input v-if="form" v-model="form.twitter" class="form-control" placeholder="@username">
            <span v-else class="skeleton-block control" />
          </label>
        </div>
        <label class="form-group">{{ t.authorAvatar }}
          <input v-if="form" v-model.lazy="form.avatar" class="form-control" :placeholder="defaultAvatarUrl">
          <span v-else class="skeleton-block control" />
        </label>
        <AdminImage class="avatar-preview" :src="form ? form.avatar || null : undefined" :fallback="defaultAvatarUrl" :alt="t.avatarPreview" />
        <h2>{{ t.signature }}</h2>
        <SignatureEditor v-if="form" v-model="form.signature" :author="form.author" />
        <div v-else class="signature-editor" aria-hidden="true">
          <span class="skeleton-block control" />
          <div class="signature-preview-bar">{{ t.signaturePreview }}</div>
          <span class="skeleton-block" style="height: 90px" />
        </div>
      </section>
      <section class="settings-section">
        <h2>{{ t.otherSettings }}</h2>
        <label class="form-group">{{ t.footer }}
          <input v-if="form" v-model="form.footer" class="form-control" maxlength="500">
          <span v-else class="skeleton-block control" />
        </label>
      </section>
    </div>
    <section v-else-if="section==='hero'" class="settings-section">
      <h2>{{ t.hero }}</h2>
      <label class="form-group">{{ t.heroName }}
        <input v-if="form" id="hero-name" v-model="form.heroName" class="form-control" maxlength="80" :placeholder="heroDefaults.name">
        <span v-else class="skeleton-block control" />
      </label>
      <label class="form-group">{{ t.bio }}
        <input v-if="form" v-model="form.heroBio" class="form-control" maxlength="500">
        <span v-else class="skeleton-block control" />
      </label>
      <label class="form-group">{{ t.heroDescription }}
        <textarea v-if="form" v-model="form.heroDescription" class="form-textarea" maxlength="500"/>
        <span v-else class="skeleton-block multiline" />
      </label>
      <label class="form-group">{{ t.quote }}
        <input v-if="form" v-model="form.heroQuote" class="form-control" maxlength="500">
        <span v-else class="skeleton-block control" />
      </label>
      <label class="switch-field"><strong>{{ t.hitokoto }}</strong>
        <span v-if="form" class="switch"><input v-model="form.hitokoto" type="checkbox"><span class="switch-track"/></span>
        <span v-else class="skeleton-block switch" />
      </label>
      <h2>{{ t.social }}</h2>
      <span v-if="!form" class="skeleton-block control" />
      <div v-for="(item,i) in form?.social" :key="i" class="inline">
        <input v-model="item.name" class="form-control social-name" :placeholder="t.name" :aria-label="t.socialName">
        <input v-model="item.url" class="form-control" placeholder="https://…" :aria-label="t.social">
        <button class="btn" type="button" @click="form?.social.splice(i,1)">{{ t.remove }}</button>
      </div>
      <div class="inline"><button v-for="name in ['GitHub','X','']" :key="name" class="btn" type="button" :disabled="!form || form.social.length>=20" @click="form?.social.push({name,url:''})">+ {{ name || t.other }}</button></div>
    </section>
    <section v-else-if="section==='appearance'" class="settings-section">
      <h2>{{ t.accent }}</h2>
      <div class="color-swatches"><button v-for="color in colors" :key="color" type="button" class="color-swatch" :class="{active:form?.accent===color}" :style="{background:color==='random'?'conic-gradient('+colors.slice(1).join(',')+')':color}" :aria-pressed="form?.accent===color" :aria-label="color==='random'?t.random:color" @click="form && (form.accent=color)"/></div>
      <label v-for="(label,key) in {grayDays:t.grayDays,reduceMotion:t.reduceMotion}" :key="key" class="switch-field">
        <strong>{{label}}</strong>
        <span v-if="form" class="switch"><input v-model="form[key]" type="checkbox"><span class="switch-track"/></span>
        <span v-else class="skeleton-block switch" />
      </label>
      <div class="form-group">
        <label for="site-start">{{ t.startLocal }}</label>
        <TimeRange v-if="form" single id="site-start" :label="t.start" v-model:from="localDate" />
        <span v-else class="skeleton-block control" />
      </div>
    </section>
    <div v-else-if="section==='services'">
      <section class="settings-section">
        <h2>{{ t.commentsLinks }}</h2>
        <label v-for="(label,key) in {requireLogin:t.requireLogin,moderateComments:t.moderate,friendsComments:t.friendsComments}" :key="key" class="switch-field">
          <strong>{{label}}</strong>
          <span v-if="form" class="switch"><input v-model="form[key]" type="checkbox"><span class="switch-track"/></span>
          <span v-else class="skeleton-block switch" />
        </label>
        <label class="form-group">{{ t.application }}
          <textarea v-if="form" v-model="form.friendsApplication" class="form-textarea" rows="4" maxlength="3000"/>
          <span v-else class="skeleton-block multiline" />
        </label>
      </section>
      <section class="settings-section">
        <h2>{{ t.reward }}</h2>
        <label v-for="(label,key) in {wechat:t.wechat,alipay:t.alipay}" :key="key" class="form-group">{{label}}
          <input v-if="form" v-model="form.reward[key]" class="form-control" :placeholder="t.blankDisable">
          <span v-else class="skeleton-block control" />
        </label>
      </section>
    </div>
  </fieldset>
</template>
<style scoped>
.general { min-width: 0; border: 0; padding: 0; margin: 0; }
.form-group { display: grid; gap: 7px; margin: 0; min-width: 0; font-weight: 500; }
.form-group :is(input,textarea,select) { font-weight: 400; min-width: 0; }
.settings-section:has(.form-grid) { gap: 0; }
.form-grid, .form-grid .form-group { margin-bottom: 18px; }
.form-grid:last-child { margin-bottom: 0; }
.form-grid + .form-group { margin-bottom: 34px; }
.inline { display: flex; gap: 10px; align-items: center; }
.inline .form-group { flex: 1; }
.avatar-preview { width: 96px; height: 96px; border-radius: 50%; margin-bottom: 20px; }
.signature-editor[aria-hidden] { margin-top: 8px; }
.signature-editor .control { width: min(100%, 280px); height: 35px; }
.social-name { max-width: 28%; }
.inline input { min-width: 0; }
.inline .btn { flex-shrink: 0; }
@media (max-width: 420px) {
  .inline { flex-wrap: wrap; }
  .inline .social-name { max-width: 100%; }
}
</style>
