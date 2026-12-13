;(function () {
  const { $, $$, toast, openModal, closeModal, modalContent } = BlogAdmin
  $$('[data-delete]').forEach(function (button) {
    button.addEventListener('click', function () {
      var target = button.closest('tr,.content-card')
      var name = button.dataset.delete || '该内容'
      adminConfirm({
        title: '删除“' + name + '”？',
        message: '删除后将无法在前台继续展示。此原型只演示界面状态，不会请求真实后端。',
        onConfirm: function () {
          if (target) target.remove()
          toast('已删除：' + name)
        },
      })
    })
  })
  $$('[data-visible-toggle]').forEach(function (input) {
    input.addEventListener('change', function () {
      toast(input.dataset.visibleToggle + (input.checked ? ' 已在前台展示' : ' 已在前台隐藏'))
    })
  })
  $$('[data-edit-content]').forEach(function (button) {
    button.addEventListener('click', function () {
      var data = button.dataset,
        kind = data.kind || '内容',
        isNew = !data.title,
        placeholder = kind === '项目' ? '封面预览' : '头像预览'
      openModal(
        '<form class="content-form" data-demo-submit="' +
          kind +
          '已保存（原型演示）"><div class="admin-modal-head"><h2>' +
          (isNew ? '添加' : '编辑') +
          kind +
          '</h2><button class="icon-button" type="button" data-close><i class="iconfont icon-close"></i></button></div><div class="admin-modal-body"><div class="form-group"><label class="form-label">名称<span class="required">*</span></label><input class="form-control" name="title" value="' +
          data.title +
          '" required></div><div class="form-group"><label class="form-label">链接<span class="required">*</span></label><input class="form-control" name="link" type="url" value="' +
          data.link +
          '" required></div><div class="form-group"><label class="form-label">简介</label><textarea class="form-textarea" name="description">' +
          data.description +
          '</textarea></div><div class="form-group"><label class="form-label">' +
          (kind === '项目' ? '封面' : '头像') +
          ' URL<span class="required">*</span></label><input class="form-control" name="image" type="url" value="' +
          data.image +
          '" required><div class="cover-preview ' +
          (kind === '项目' ? 'project-preview' : 'avatar-preview') +
          '" id="content-image-preview">' +
          (data.image ? '<img src="' + data.image + '" alt="图片预览">' : placeholder) +
          '</div></div></div><div class="admin-modal-footer"><button class="btn" type="button" data-close>取消</button><button class="btn btn-primary" type="submit">保存' +
          kind +
          '</button></div></form>',
      )
      $$('[data-close]').forEach(function (b) {
        b.addEventListener('click', closeModal)
      })
      var image = $('[name=image]', modalContent)
      image.addEventListener('input', function () {
        var box = $('#content-image-preview')
        box.innerHTML = image.value ? '<img src="' + image.value + '" alt="图片预览">' : placeholder
      })
    })
  })
})()
