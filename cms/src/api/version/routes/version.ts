// Public: the deploy workflow reads it to see which image is running.
export default {
  routes: [
    {
      method: 'GET',
      path: '/version',
      handler: 'version.index',
      config: { auth: false },
    },
  ],
};
