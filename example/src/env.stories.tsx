export default { component: () => <p>{`${process.env.STORYBOOK_GREETING}|${import.meta.env.STORYBOOK_GREETING}|${import.meta.env.MODE}`}</p>, tags: ["!test"] };
export const Values = {};
