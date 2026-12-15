<script setup lang="ts">
import { computed, ref } from 'vue';
import type { SiteConfiguration } from '../../common/management';
import SignatureEditor from './SignatureEditor.vue';
const props = defineProps<{ section:string; busy:boolean }>();
const form = defineModel<SiteConfiguration['settings']>({required:true});
const colors = ['random','#F55555','#0396FF','#FB7287','#F072B6','#9F44D3','#32CCBC'];
const avatarFailed = ref('');
const keywords = computed({
  get:()=> form.value.keywords.join(', '),
  set:(val:string)=> { form.value.keywords=val.split(/[,，]/).map(k=>k.trim()).filter(Boolean); },
});
const localDate = computed({
  get:()=>{
    const date = new Date(form.value.startTime);
    return Number.isNaN(+date) ? '' : new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,19);
  },
  set:(input:string)=> { form.value.startTime=input ? new Date(input).toISOString() : ''; },
});
</script>
<template>
  <fieldset class="general" :disabled="props.busy">
    <div v-show="section==='basic'">
      <section class="settings-section">
        <h2>站点信息</h2>
        <div class="form-grid">
          <label class="form-group">站点名称<input id="site-title" v-model="form.title" class="form-control" maxlength="80" required></label>
          <label class="form-group">站点地址<input v-model="form.url" class="form-control" type="url" placeholder="默认使用当前域名"></label>
        </div>
        <label class="form-group">站点描述<textarea v-model="form.description" class="form-textarea" rows="3" maxlength="2000"/></label>
        <div class="form-grid">
          <label class="form-group">语言<select v-model="form.language" class="form-select"><option value="zh-CN">zh-CN</option><option value="en-US">en-US</option></select></label>
          <label class="form-group">每页文章数<input v-model.number="form.pageSize" class="form-control" type="number" min="1" max="50" required></label>
        </div>
      </section>
      <section class="settings-section">
        <h2>作者信息</h2>
        <div class="form-grid">
          <label class="form-group">作者名称<input id="author-name" v-model="form.author" class="form-control" maxlength="40" required></label>
          <label class="form-group">Twitter ID<input v-model="form.twitter" class="form-control" placeholder="@username"></label>
        </div>
        <label class="form-group">作者头像 URL<input v-model.lazy="form.avatar" class="form-control" placeholder="/images/hanbing.jpg"></label>
        <img class="avatar-preview" :src="form.avatar && form.avatar!==avatarFailed ? form.avatar : '/images/hanbing.jpg'" alt="作者头像预览" @error="avatarFailed=form.avatar || ''">
        <h2>作者签名</h2>
        <SignatureEditor v-model="form.signature" :author="form.author" />
      </section>
      <section class="settings-section">
        <h2>其他站点信息</h2>
        <label class="form-group">副标题<input v-model="form.subtitle" class="form-control" maxlength="500"></label>
        <label class="form-group">关键词（逗号分隔）<input v-model.lazy="keywords" class="form-control"></label>
        <label class="form-group">页脚文案<input v-model="form.footer" class="form-control" maxlength="500"></label>
      </section>
    </div>
    <section v-show="section==='hero'" class="settings-section">
      <h2>首页 Hero</h2>
      <label class="form-group">首页昵称<input id="hero-name" v-model="form.heroName" class="form-control" maxlength="80" placeholder="Hanbing"></label>
      <label class="form-group">个人简介<input v-model="form.heroBio" class="form-control" maxlength="500"></label>
      <label class="form-group">描述<textarea v-model="form.heroDescription" class="form-textarea" maxlength="500"/></label>
      <label class="form-group">固定引言<input v-model="form.heroQuote" class="form-control" maxlength="500"></label>
      <label class="switch-field"><strong>固定引言为空时显示一言</strong><span class="switch"><input v-model="form.hitokoto" type="checkbox"><span class="switch-track"/></span></label>
      <h2>社交链接</h2>
      <div v-for="(item,i) in form.social" :key="i" class="inline">
        <input v-model="item.name" class="form-control social-name" placeholder="名称" aria-label="社交入口名称">
        <input v-model="item.url" class="form-control" placeholder="https://…" aria-label="社交链接">
        <button class="btn" type="button" @click="form.social.splice(i,1)">移除</button>
      </div>
      <div class="inline"><button v-for="name in ['GitHub','X','其他']" :key="name" class="btn" type="button" :disabled="form.social.length>=20" @click="form.social.push({name:name==='其他'?'':name,url:''})">+ {{name}}</button></div>
    </section>
    <section v-show="section==='appearance'" class="settings-section">
      <h2>主题强调色</h2>
      <div class="color-swatches"><button v-for="color in colors" :key="color" type="button" class="color-swatch" :class="{active:form.accent===color}" :style="{background:color==='random'?'conic-gradient('+colors.slice(1).join(',')+')':color}" :aria-pressed="form.accent===color" :aria-label="color==='random'?'随机配色':color" @click="form.accent=color"/></div>
      <span class="form-help">{{form.accent==='random'?'每次加载随机选择配色':form.accent}} · 深色模式使用对应的浅色强调色</span>
      <label class="switch-field"><strong>特殊日期开启灰度</strong><span class="switch"><input v-model="form.grayDays" type="checkbox"><span class="switch-track"/></span></label>
      <label class="switch-field"><strong>减少动效</strong><span class="switch"><input v-model="form.reduceMotion" type="checkbox"><span class="switch-track"/></span></label>
      <div class="inline"><label class="form-group">站点运行起始时间（本地时间）<input v-model="localDate" class="form-control" type="datetime-local" step="1"></label><button type="button" class="btn" @click="form.startTime=new Date().toISOString()">现在</button><button type="button" class="btn" @click="form.startTime=new Date(new Date().setHours(0,0,0,0)).toISOString()">今天</button></div>
    </section>
    <div v-show="section==='services'">
      <section class="settings-section">
        <h2>评论与友链</h2>
        <label class="switch-field"><strong>仅允许登录用户评论</strong><span class="switch"><input v-model="form.requireLogin" type="checkbox"><span class="switch-track"/></span></label>
        <p class="form-help">未配置 GitHub 登录时，此限制暂不生效，游客可直接评论；配置后按此开关执行。</p>
        <label class="switch-field"><strong>新评论需要审核</strong><span class="switch"><input v-model="form.moderateComments" type="checkbox"><span class="switch-track"/></span></label>
        <label class="switch-field"><strong>开启友链评论</strong><span class="switch"><input v-model="form.friendsComments" type="checkbox"><span class="switch-track"/></span></label>
        <label class="form-group">友链申请说明<textarea v-model="form.friendsApplication" class="form-textarea" rows="4" maxlength="3000"/></label>
      </section>
      <section class="settings-section">
        <h2>赞赏</h2>
        <label class="form-group">微信赞赏码地址<input v-model="form.reward.wechat" class="form-control" placeholder="留空关闭"></label>
        <label class="form-group">支付宝收款码地址<input v-model="form.reward.alipay" class="form-control" placeholder="留空关闭"></label>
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
.avatar-preview { width: 96px; height: 96px; object-fit: cover; border-radius: 50%; margin-bottom: 20px; }
.social-name { max-width: 28%; }
.inline input { min-width: 0; }
.inline .btn { flex-shrink: 0; }
.inline:has([type=datetime-local]) { align-items: end; flex-wrap: wrap; }
.inline:has([type=datetime-local]) label { min-width: 200px; }
@media (max-width: 420px) {
  .inline { flex-wrap: wrap; }
  .inline .social-name { max-width: 100%; }
}
</style>
