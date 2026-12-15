// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';
import ToastHost from '../src/components/shared/ToastHost.vue';
import { UI, toastError } from '../src/common/ui';
import { entryStyles } from '../src/entry-server';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('生产页面加载共享组件的样式，跳过重复依赖和后台专用样式', () => {
  expect(entryStyles({
    main: { file:'main.js', imports:['shared','avatars'], css:['site.css'] },
    shared: { file:'shared.js', imports:['avatars'], css:['shared.css'] },
    avatars: { file:'avatars.js', css:['avatars.css'] },
    admin: { file:'admin.js', css:['admin.css'] },
  }, 'main')).toEqual(['avatars.css','shared.css','site.css']);
});

test('提示按新旧顺序最多显示三层，警告与错误使用纯文本，加载提示只主动关闭', async () => {
  vi.useFakeTimers();
  const host = mount(ToastHost);
  const loading = UI.toast('模型列表获取中', {type:'loading',duration:100});
  UI.toast('站点设置已更新');
  UI.toast('评论已提交', {type:'warning',description:'等待审核'});
  toastError('文章保存失败', new Error('<img src=x>'));
  await nextTick();
  expect(host.findAll('.toast-card')).toHaveLength(3);
  expect(host.get('[role=alert]').text()).toContain('<img src=x>');
  expect(host.find('img').exists()).toBe(false);
  expect(host.findAll('[inert]')).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(5001);
  expect(host.findAll('.toast-card')).toHaveLength(1);
  expect(host.get('[data-kind=loading]').find('button').exists()).toBe(false);
  UI.dismissToast(loading);
  await nextTick();
  expect(host.find('.toast-card').exists()).toBe(false);
  host.unmount();
});

test('悬停及后台状态按剩余时长暂停，持久提示可用 Esc 关闭', async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document,'hidden','get').mockReturnValue(false);
  const host = mount(ToastHost);
  UI.toast('签名已导入',{duration: Infinity});
  UI.toast('文章已发布',{duration: 1000});
  await vi.advanceTimersByTimeAsync(400);
  await host.trigger('mouseenter');
  expect(host.findAll('[inert]')).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(3000);
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  await host.trigger('mouseleave');
  await vi.advanceTimersByTimeAsync(3000);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(599);
  expect(host.findAll('.toast-card')).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(2);
  expect(host.findAll('.toast-card')).toHaveLength(1);
  await host.get('.toast-card').trigger('keydown', { key:'Escape' });
  expect(host.find('.toast-card').exists()).toBe(false);
  host.unmount();
});
