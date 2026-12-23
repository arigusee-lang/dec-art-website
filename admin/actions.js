// Preview and save operate on the selected page, publication on all drafts.
export function actionState({locked, current, dirty, drafts, slug, deploying, canPublish}) {
  const pending = drafts.includes(slug);
  return {
    preview: !!current && !locked && (dirty || pending),
    save: !!current && !locked && dirty && !deploying && !current.conflict,
    publish: !!current && !locked && !dirty && !deploying && canPublish && drafts.length > 0
  };
}
