// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { expect, test } from 'vitest';
import AdminSelect from '../src/components/admin/AdminSelect.vue';
import TimeRange from '../src/components/admin/TimeRange.vue';

const global = { stubs: { teleport: true } };

test('分类支持数字搜索、键盘新增相似名称和清除选择', async () => {
  const wrapper = mount(defineComponent({
    components: { AdminSelect },
    data: () => ({ category: '1', choices: { '1':'1', '开发笔记':'开发笔记' } }),
    template: `<AdminSelect id="category" label="分类" v-model="category" :options="choices"
      search-label="搜索或新增分类" placeholder="选择分类" create />`,
  }), { global });
  const trigger = wrapper.get('#category');
  await trigger.trigger('click');
  await flushPromises();
  await wrapper.get('input').setValue('1');
  expect(wrapper.findAll('[role=option]')).toHaveLength(1);
  expect(wrapper.get('[aria-selected=true]').text()).toBe('1');
  await wrapper.get('input').setValue(' 开发 ');
  expect(wrapper.findAll('[role=option]').map(option => option.text())).toEqual(['开发笔记','新增分类「开发」']);
  await wrapper.get('input').trigger('keydown', { key:'ArrowDown' });
  await wrapper.get('input').trigger('keydown', { key:'Enter' });
  expect(trigger.text()).toBe('开发');
  await trigger.trigger('click');
  await flushPromises();
  await wrapper.findAll('[role=option]').at(-1)!.trigger('click');
  expect(trigger.text()).toBe('选择分类');
  wrapper.unmount();
});

test('单个时间确认到秒，Esc 取消后保留原值', async () => {
  const wrapper = mount(TimeRange, { global, props:{ from:'2026-12-01T07:04:01', single:true, label:'发布日期' } });
  const trigger = wrapper.get('.time-range-trigger');
  await trigger.trigger('click');
  await wrapper.get('input').setValue('2026-12-15T09:30:17');
  await wrapper.get('[role=dialog]').trigger('keydown', { key:'Escape' });
  expect(wrapper.emitted('update:from')).toBeUndefined();
  await trigger.trigger('click');
  expect((wrapper.get('input').element as HTMLInputElement).value).toBe('2026-12-01T07:04:01');
  await wrapper.get('input').setValue('2026-12-15T09:30:17');
  await wrapper.get('.time-range-apply').trigger('click');
  expect(wrapper.emitted('update:from')).toEqual([['2026-12-15T09:30:17']]);
  expect(wrapper.emitted('update:to')).toBeUndefined();
  wrapper.unmount();
});

test('时间标签保留秒数，单个时间必填，范围可以只填结束时间', async () => {
  const wrapper = mount(TimeRange, { global, props: { from: '2026-12-15T09:30', single: true } });
  const trigger = wrapper.get('.time-range-trigger');
  expect(trigger.attributes('title')).toBe('2026-12-15 09:30:00');
  await wrapper.setProps({ from: '' });
  expect(trigger.attributes('title')).toBe('选择时间');
  await trigger.trigger('click');
  await wrapper.get('.time-range-apply').trigger('click');
  expect(wrapper.get('[role=alert]').text()).toBe('请选择有效的日期和时间');
  expect(wrapper.emitted('update:from')).toBeUndefined();
  await wrapper.get('[role=dialog]').trigger('keydown', { key: 'Escape' });
  await wrapper.setProps({ single: false });
  expect(trigger.attributes('title')).toBe('时间范围');
  await wrapper.setProps({ to: '2026-12-15T09:30:17' });
  expect(trigger.attributes('title')).toBe('- ~ 2026-12-15 09:30:17');
  wrapper.unmount();
});

test('时间范围拒绝逆序日期，允许单边筛选', async () => {
  const wrapper = mount(TimeRange, { global, props:{ from:'2026-12-15T10:00:03', to:'2026-12-15T09:59:55' } });
  await wrapper.get('.time-range-trigger').trigger('click');
  await wrapper.get('.time-range-apply').trigger('click');
  expect(wrapper.get('[role=alert]').text()).toContain('起始时间不能晚于结束时间');
  expect(wrapper.emitted('update:to')).toBeUndefined();
  await wrapper.findAll('input')[1]!.setValue('');
  await wrapper.get('.time-range-apply').trigger('click');
  expect(wrapper.emitted('update:to')).toEqual([['']]);
  wrapper.unmount();
});
