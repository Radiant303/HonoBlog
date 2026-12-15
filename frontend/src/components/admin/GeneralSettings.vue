<script setup lang="ts">
import { computed } from 'vue';
import AdminImage from './AdminImage.vue';
import type { SiteConfiguration } from '../../common/management';
import TimeRange from './TimeRange.vue';
import AdminSelect from './AdminSelect.vue';
import SignatureEditor from './SignatureEditor.vue';
const props = defineProps<{ section:string; busy:boolean }>();
const form = defineModel<SiteConfiguration['settings']>();
const colors = ['random','#F55555','#0396FF','#FB7287','#F072B6','#9F44D3','#32CCBC'];
const localDate = computed({
  get:()=>{
    if (!form.value) return '';
    const date = new Date(form.value.startTime);
    return Number.isNaN(+date) ? '' : new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,19);
  },
  set:(input:string)=> { if (form.value) form.value.startTime=input ? new Date(input).toISOString() : ''; },
});
</script>
<template>
  <fieldset class="general" :disabled="!form || props.busy">
    <div v-if="section==='basic'">
      <section class="settings-section">
        <h2>站点信息</h2>
        <div class="form-grid">
          <label class="form-group">站点名称
            <input v-if="form" id="site-title" v-model="form.title" class="form-control" maxlength="80" required>
            <span v-else class="skeleton-block control" />
          </label>
          <label class="form-group">站点地址
            <input v-if="form" v-model="form.url" class="form-control" type="url" placeholder="默认使用当前域名">
            <span v-else class="skeleton-block control" />
          </label>
        </div>
        <label class="form-group">站点描述
          <textarea v-if="form" v-model="form.description" class="form-textarea" rows="3" maxlength="2000"/>
          <span v-else class="skeleton-block multiline" />
        </label>
        <div class="form-grid">
          <div class="form-group"><label for="site-language">语言</label>
            <AdminSelect v-if="form" id="site-language" v-model="form.language" label="语言" :options="{'zh-CN':'zh-CN','en-US':'en-US'}" />
            <span v-else class="skeleton-block control" />
          </div>
          <label class="form-group">每页文章数
            <input v-if="form" v-model.number="form.pageSize" class="form-control" type="number" min="1" max="50" required>
            <span v-else class="skeleton-block control" />
          </label>
        </div>
      </section>
      <section class="settings-section">
        <h2>作者信息</h2>
        <div class="form-grid">
          <label class="form-group">作者名称
            <input v-if="form" id="author-name" v-model="form.author" class="form-control" maxlength="40" required>
            <span v-else class="skeleton-block control" />
          </label>
          <label class="form-group">Twitter ID
            <input v-if="form" v-model="form.twitter" class="form-control" placeholder="@username">
            <span v-else class="skeleton-block control" />
          </label>
        </div>
        <label class="form-group">作者头像 URL
          <input v-if="form" v-model.lazy="form.avatar" class="form-control" placeholder="/images/hanbing.jpg">
          <span v-else class="skeleton-block control" />
        </label>
        <AdminImage class="avatar-preview" :src="form ? form.avatar || null : undefined" fallback="/images/hanbing.jpg" alt="作者头像预览" />
        <h2>作者签名</h2>
        <SignatureEditor v-if="form" v-model="form.signature" :author="form.author" />
        <div v-else class="signature-editor" aria-hidden="true">
          <span class="skeleton-block control" />
          <div class="signature-preview-bar">签名预览</div>
          <span class="skeleton-block" style="height: 90px" />
        </div>
      </section>
      <section class="settings-section">
        <h2>其他站点信息</h2>
        <label class="form-group">页脚文案
          <input v-if="form" v-model="form.footer" class="form-control" maxlength="500">
          <span v-else class="skeleton-block control" />
        </label>
      </section>
    </div>
    <section v-else-if="section==='hero'" class="settings-section">
      <h2>首页 Hero</h2>
      <label class="form-group">首页昵称
        <input v-if="form" id="hero-name" v-model="form.heroName" class="form-control" maxlength="80" placeholder="Hanbing">
        <span v-else class="skeleton-block control" />
      </label>
      <label class="form-group">个人简介
        <input v-if="form" v-model="form.heroBio" class="form-control" maxlength="500">
        <span v-else class="skeleton-block control" />
      </label>
      <label class="form-group">描述
        <textarea v-if="form" v-model="form.heroDescription" class="form-textarea" maxlength="500"/>
        <span v-else class="skeleton-block multiline" />
      </label>
      <label class="form-group">固定引言
        <input v-if="form" v-model="form.heroQuote" class="form-control" maxlength="500">
        <span v-else class="skeleton-block control" />
      </label>
      <label class="switch-field"><strong>固定引言为空时显示一言</strong>
        <span v-if="form" class="switch"><input v-model="form.hitokoto" type="checkbox"><span class="switch-track"/></span>
        <span v-else class="skeleton-block switch" />
      </label>
      <h2>社交链接</h2>
      <span v-if="!form" class="skeleton-block control" />
      <div v-for="(item,i) in form?.social" :key="i" class="inline">
        <input v-model="item.name" class="form-control social-name" placeholder="名称" aria-label="社交入口名称">
        <input v-model="item.url" class="form-control" placeholder="https://…" aria-label="社交链接">
        <button class="btn" type="button" @click="form?.social.splice(i,1)">移除</button>
      </div>
      <div class="inline"><button v-for="name in ['GitHub','X','其他']" :key="name" class="btn" type="button" :disabled="!form || form.social.length>=20" @click="form?.social.push({name:name==='其他'?'':name,url:''})">+ {{name}}</button></div>
    </section>
    <section v-else-if="section==='appearance'" class="settings-section">
      <h2>主题强调色</h2>
      <div class="color-swatches"><button v-for="color in colors" :key="color" type="button" class="color-swatch" :class="{active:form?.accent===color}" :style="{background:color==='random'?'conic-gradient('+colors.slice(1).join(',')+')':color}" :aria-pressed="form?.accent===color" :aria-label="color==='random'?'随机配色':color" @click="form && (form.accent=color)"/></div>
      <label v-for="(label,key) in {grayDays:'特殊日期开启灰度',reduceMotion:'减少动效'}" :key="key" class="switch-field">
        <strong>{{label}}</strong>
        <span v-if="form" class="switch"><input v-model="form[key]" type="checkbox"><span class="switch-track"/></span>
        <span v-else class="skeleton-block switch" />
      </label>
      <div class="form-group">
        <label for="site-start">站点运行起始时间（本地时间）</label>
        <TimeRange v-if="form" single id="site-start" label="站点运行起始时间" v-model:from="localDate" />
        <span v-else class="skeleton-block control" />
      </div>
    </section>
    <div v-else-if="section==='services'">
      <section class="settings-section">
        <h2>评论与友链</h2>
        <label v-for="(label,key) in {requireLogin:'仅允许登录用户评论',moderateComments:'新评论需要审核',friendsComments:'开启友链评论'}" :key="key" class="switch-field">
          <strong>{{label}}</strong>
          <span v-if="form" class="switch"><input v-model="form[key]" type="checkbox"><span class="switch-track"/></span>
          <span v-else class="skeleton-block switch" />
        </label>
        <label class="form-group">友链申请说明
          <textarea v-if="form" v-model="form.friendsApplication" class="form-textarea" rows="4" maxlength="3000"/>
          <span v-else class="skeleton-block multiline" />
        </label>
      </section>
      <section class="settings-section">
        <h2>赞赏</h2>
        <label v-for="(label,key) in {wechat:'微信赞赏码地址',alipay:'支付宝收款码地址'}" :key="key" class="form-group">{{label}}
          <input v-if="form" v-model="form.reward[key]" class="form-control" placeholder="留空关闭">
          <span v-else class="skeleton-block control" />
        </label>
      </section>
    </div>
  </fieldset>
</template>
<style scoped>
.general { min-width: 0; border: 0; padding: 0; margin: 0; }
.settings-section { display: grid; gap: 16px; grid-template-columns: minmax(0,1fr); font-size: 14px; }
.form-group { display: grid; gap: 7px; margin: 0; min-width: 0; font-weight: 500; }
.form-group :is(input,textarea,select) { font-weight: 400; min-width: 0; }
.settings-section:has(.form-grid) { gap: 0; }
.form-grid, .form-grid .form-group { margin-bottom: 18px; }
.form-grid:last-child { margin-bottom: 0; }
.form-grid + .form-group { margin-bottom: 34px; }
.switch-field { padding: 0; }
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
