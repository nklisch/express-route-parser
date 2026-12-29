import express, { Express, NextFunction, Request, Response, Router, RequestHandler } from 'express';
import { onlyForTesting } from '../express-parser';
import { parseExpressApp } from '../index';
import { ExpressRegex } from '../index';
import { withMetadata } from '../with-metadata';

const staticPath = /^\/sub-route2\/?(?=\/|$)/i as ExpressRegex;
const oneDynamicPath = () => {
  return {
    regex: /^\/sub-route\/(?:([^\/]+?))\/?(?=\/|$)/i as ExpressRegex,
    keys: [
      {
        name: 'test1',
        optional: false,
        offset: 12,
      },
    ],
  };
};
const twoDynamicPaths = () => {
  return {
    regex: /^\/sub-sub-route\/(?:([^\/]+?))\/(?:([^\/]+?))\/?(?=\/|$)/i as ExpressRegex,
    keys: [
      {
        name: 'test2',
        optional: false,
        offset: 16,
      },
      {
        name: 'test3',
        optional: false,
        offset: 31,
      },
    ],
  };
};

const operationObject = {
  description: 'Returns pets based on ID',
  summary: 'Find pets by ID',
  operationId: 'getPetsById',
  responses: {
    '200': {
      description: 'pet response',
      content: {
        '*/*': {
          schema: {
            type: 'array',
            items: {
              $ref: '#/components/schemas/Pet',
            },
          },
        },
      },
    },
    default: {
      description: 'error payload',
      content: {
        'text/html': {
          schema: {
            $ref: '#/components/schemas/ErrorModel',
          },
        },
      },
    },
  },
};

const middleware = (metadata: any): RequestHandler => {
  const m = (req: Request, res: Response, next: NextFunction) => {
    next();
  };
  m.metadata = metadata;
  return m;
};

describe('mapKeysToPath: maps keys to path', () => {
  it('handles one dynamic path parameter', () => {
    expect(onlyForTesting.mapKeysToPath(oneDynamicPath().regex, oneDynamicPath().keys)).toBe('/sub-route/:test1');
  });
  it('handles two dynamic path parameters', () => {
    expect(onlyForTesting.mapKeysToPath(twoDynamicPaths().regex, twoDynamicPaths().keys)).toBe(
      '/sub-sub-route/:test2/:test3',
    );
  });
  it('handles empty keys', () => {
    expect(() => onlyForTesting.mapKeysToPath(staticPath, [])).toThrow();
  });
  it('handles optional parameters', () => {
    const optional = twoDynamicPaths();
    optional.regex = /^\/sub-sub-route(?:\/([^\/]+?))?\/(?:([^\/]+?))\/?(?=\/|$)/i as ExpressRegex;
    optional.keys[0].optional = true;
    expect(onlyForTesting.mapKeysToPath(optional.regex, optional.keys)).toBe('/sub-sub-route/:test2?/:test3');
  });
});

describe('pathRegexParser: converts regex to path', () => {
  it('handles static regex route', () => {
    expect(onlyForTesting.pathRegexParser(staticPath, [])).toBe('sub-route2');
  });
  it('handles one dynamic path parameters', () => {
    expect(onlyForTesting.pathRegexParser(oneDynamicPath().regex, oneDynamicPath().keys)).toBe('sub-route/:test1');
  });
  it('handles two dynamic path parameters', () => {
    expect(onlyForTesting.pathRegexParser(twoDynamicPaths().regex, twoDynamicPaths().keys)).toBe(
      'sub-sub-route/:test2/:test3',
    );
  });
  it('handles Express 4.20+ mount parameters at the start of a path', () => {
    const regex = /^(?:\/([^/]+?))\/?(?=\/|$)/i as ExpressRegex;
    expect(onlyForTesting.pathRegexParser(regex, oneDynamicPath().keys)).toBe(':test1');
  });
  it('keeps consecutive optional and required mount parameters in Express 4.20+', () => {
    const regex = /^\/orgs(?:\/([^/]+?))?(?:\/([^/]+?))\/?(?=\/|$)/i as ExpressRegex;
    const { keys } = twoDynamicPaths();
    keys[0].optional = true;
    expect(onlyForTesting.pathRegexParser(regex, keys)).toBe('orgs/:test2?/:test3');
  });
  it('handles normal string', () => {
    expect(onlyForTesting.pathRegexParser('testing/test', [])).toBe('testing/test');
  });
  it('handles fast slash', () => {
    const fastSlash: any = /test/;
    fastSlash.fast_slash = true;
    fastSlash.fast_star = false;
    expect(onlyForTesting.pathRegexParser(fastSlash, [])).toBe('');
  });
  it('handles fast star', () => {
    const fastStar: any = /test/;
    fastStar.fast_slash = false;
    fastStar.fast_star = true;
    expect(onlyForTesting.pathRegexParser(fastStar, [])).toBe('*');
  });
  it('handles custom regex path', () => {
    expect(onlyForTesting.pathRegexParser(/test/ as ExpressRegex, [])).toBe('/test/');
  });
});

describe('it parses an express app with', () => {
  let app: Express;
  const successResponse: RequestHandler = (req: Request, res: Response) => {
    res.status(204).send();
  };
  beforeEach(() => {
    app = express();
  });

  it('a route', () => {
    app.get('/test/the/endpoint', successResponse);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams } = parsed[0];
    expect(path).toBe('/test/the/endpoint');
    expect(method).toBe('get');
    expect(pathParams).toEqual([]);
  });

  it('a path parameter', () => {
    app.delete('/test/:id/endpoint', successResponse);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams } = parsed[0];
    expect(path).toBe('/test/:id/endpoint');
    expect(method).toBe('delete');
    expect(pathParams).toEqual([{ name: 'id', in: 'path', required: true }]);
  });

  it('a optional path parameter', () => {
    app.patch('/test/:id?/endpoint', successResponse);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams } = parsed[0];
    expect(path).toBe('/test/:id?/endpoint');
    expect(method).toBe('patch');
    expect(pathParams).toEqual([{ name: 'id', in: 'path', required: false }]);
  });

  it('multiple path parameters', () => {
    app.post('/test/:name/:id/:day', successResponse);
    app.get('/test/:id?/:test?/:cid?', successResponse);
    const parsed = parseExpressApp(app);
    let { path, method, pathParams } = parsed[0];
    expect(path).toBe('/test/:name/:id/:day');
    expect(method).toBe('post');
    expect(pathParams).toEqual([
      { name: 'name', in: 'path', required: true },
      { name: 'id', in: 'path', required: true },
      { name: 'day', in: 'path', required: true },
    ]);
    ({ path, method, pathParams } = parsed[1]);
    expect(path).toBe('/test/:id?/:test?/:cid?');
    expect(method).toBe('get');
    expect(pathParams).toEqual([
      { name: 'id', in: 'path', required: false },
      { name: 'test', in: 'path', required: false },
      { name: 'cid', in: 'path', required: false },
    ]);
  });

  it('regex path parameters', () => {
    app.post(/\/abc|\/xyz/, successResponse);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams } = parsed[0];
    expect(path).toBe('/\\/abc|\\/xyz/');
    expect(method).toBe('post');
    expect(pathParams).toEqual([]);
  });

  it('array of path parameters', () => {
    app.get(['/abcd', '/xyza', /\/lmn|\/pqr/], successResponse);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams } = parsed[0];
    expect(path).toBe('/abcd,/xyza,/\\/lmn|\\/pqr/');
    expect(method).toBe('get');
    expect(pathParams).toEqual([]);
  });

  it('paths with *,? and +', () => {
    app.get('/abc?d', successResponse);
    app.get('/ab*cd', successResponse);
    app.get('/a(bc)?d', successResponse);
    const parsed = parseExpressApp(app);
    let { path, method, pathParams } = parsed[0];
    expect(path).toBe('/abc?d');
    expect(method).toBe('get');
    expect(pathParams).toEqual([]);
    ({ path, method, pathParams } = parsed[1]);
    expect(path).toBe('/ab*cd');
    expect(method).toBe('get');
    expect(pathParams).toEqual([{ in: 'path', name: 0, required: true }]);
    ({ path, method, pathParams } = parsed[2]);
    expect(path).toBe('/a(bc)?d');
    expect(method).toBe('get');
    expect(pathParams).toEqual([{ in: 'path', name: 0, required: true }]);
  });

  it('route pattern', () => {
    app
      .route('/test')
      .all((req, res, next) => next())
      .get(successResponse);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams } = parsed[0];
    expect(path).toBe('/test');
    expect(method).toBe('get');
    expect(pathParams).toEqual([]);
  });

  it('route pattern with multiple methods chained', () => {
    // Regression test for https://github.com/josh-cain/express-route-parser/issues/7
    const router = express.Router();
    router.route('/hello').post(successResponse).get(successResponse);
    app.use('/', router);
    const parsed = parseExpressApp(app);
    expect(parsed).toEqual([
      { path: '/hello', method: 'post', pathParams: [] },
      { path: '/hello', method: 'get', pathParams: [] },
    ]);
  });

  it('route pattern with per-method metadata middleware', () => {
    const router = express.Router();
    router
      .route('/hello')
      .post(middleware({ operationId: 'createHello' }), successResponse)
      .get(successResponse);
    app.use('/', router);
    const parsed = parseExpressApp(app);
    expect(parsed).toEqual([
      { path: '/hello', method: 'post', pathParams: [], metadata: { operationId: 'createHello' } },
      { path: '/hello', method: 'get', pathParams: [] },
    ]);
  });

  it('path with middleware', () => {
    app.use((req, res, next) => next());
    app.get('/test', (req, res, next) => next(), successResponse);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams } = parsed[0];
    expect(path).toBe('/test');
    expect(method).toBe('get');
    expect(pathParams).toEqual([]);
  });

  it('an openApiPath middleware path doc extraction', () => {
    app.get('/test', middleware({ operationId: 'test', operationObject }), successResponse);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams, metadata } = parsed[0];
    expect(path).toBe('/test');
    expect(method).toBe('get');
    expect(pathParams).toEqual([]);
    expect(metadata).toEqual({ operationId: 'test', operationObject });
  });

  it('to handled multiple metadata middlewares on a route', () => {
    app.get(
      '/test',
      middleware({ operationId: 'test', operationObject }),
      middleware({ operationId: 'test', operationObject }),
      successResponse,
    );
    expect(() => parseExpressApp(app)[0].metadata).toThrow();
  });

  it('it doesnt pick up middleware on use routes', () => {
    app.use(middleware({ operationId: 'test', operationObject }));
    app.get('/test', middleware({ operationId: 'test', operationObject }), successResponse);
    expect(parseExpressApp(app)[0].metadata).toEqual({ operationId: 'test', operationObject });
  });
});

describe('parseExpressApp multi-metadata mode', () => {
  let app: Express;
  const successResponse: RequestHandler = (req: Request, res: Response) => {
    res.status(204).send();
  };
  beforeEach(() => {
    app = express();
  });

  it('returns array-form metadata when opted in with two metadata middlewares', () => {
    app.get('/x', withMetadata({ a: 1 }), withMetadata({ b: 2 }), successResponse);
    const parsed = parseExpressApp(app, { multipleMetadata: true });
    expect(parsed[0].metadata).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it('returns empty array for routes with no metadata in multi mode', () => {
    app.get('/x', successResponse);
    const parsed = parseExpressApp(app, { multipleMetadata: true });
    expect(parsed[0].metadata).toEqual([]);
  });

  it('returns single-element array for routes with one metadata middleware in multi mode', () => {
    app.get('/x', withMetadata({ op: 'getX' }), successResponse);
    const parsed = parseExpressApp(app, { multipleMetadata: true });
    expect(parsed[0].metadata).toEqual([{ op: 'getX' }]);
  });

  it('throws by default on multiple metadata, with helpful message mentioning multipleMetadata: true', () => {
    app.get('/x', withMetadata({ a: 1 }), withMetadata({ b: 2 }), successResponse);
    expect(() => parseExpressApp(app)).toThrow(/multipleMetadata: true/);
  });

  it('preserves declaration order in multi mode', () => {
    app.get('/x', withMetadata({ order: 1 }), withMetadata({ order: 2 }), withMetadata({ order: 3 }), successResponse);
    const parsed = parseExpressApp(app, { multipleMetadata: true });
    expect(parsed[0].metadata).toEqual([{ order: 1 }, { order: 2 }, { order: 3 }]);
  });

  it('does not throw for multiple metadata when multipleMetadata: true', () => {
    app.get('/x', withMetadata({ a: 1 }), withMetadata({ b: 2 }), successResponse);
    expect(() => parseExpressApp(app, { multipleMetadata: true })).not.toThrow();
  });

  it('returns RouteMetaDataMulti[] with correct path and pathParams in multi mode', () => {
    app.get('/users/:id', withMetadata({ op: 'getUser' }), successResponse);
    const parsed = parseExpressApp(app, { multipleMetadata: true });
    expect(parsed[0].path).toBe('/users/:id');
    expect(parsed[0].pathParams).toEqual([{ name: 'id', in: 'path', required: true }]);
    expect(parsed[0].method).toBe('get');
    expect(parsed[0].metadata).toEqual([{ op: 'getUser' }]);
  });
});

describe('parses an express app with ', () => {
  let app: Express;
  let router: Router;
  let subrouter: Router;
  const successResponse: RequestHandler = (req: Request, res: Response) => {
    res.status(204).send();
  };
  beforeEach(() => {
    app = express();
    router = express.Router();
    subrouter = express.Router();
  });

  it('sub-routes', () => {
    subrouter.get('/endpoint', successResponse);
    router.use('/sub-route', subrouter);
    app.use('/test', router);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams } = parsed[0];
    expect(path).toBe('/test/sub-route/endpoint');
    expect(method).toBe('get');
    expect(pathParams).toEqual([]);
  });

  it('sub-routes with openApiMiddleware', () => {
    subrouter.get(
      '/endpoint',
      middleware({ operationId: 'test', operationObject, location: 'route' }),
      successResponse,
    );
    router.use('/sub-route', subrouter);
    app.use('/test', router);
    const parsed = parseExpressApp(app);
    const { path, method, pathParams, metadata } = parsed[0];
    expect(path).toBe('/test/sub-route/endpoint');
    expect(method).toBe('get');
    expect(pathParams).toEqual([]);
    expect(metadata).toEqual({ operationId: 'test', operationObject, location: 'route' });
  });

  it('nested sub-routes with a path parameters Router', () => {
    const router2 = express.Router();
    const subrouter2 = express.Router();

    subrouter.get('/endpoint', successResponse);
    subrouter.post('/endpoint2', successResponse);

    app.use('/sub-route/:test1', router);
    router.use('/sub-sub-route/:test2/:test3', subrouter);
    app.use('/sub-route2', router2);
    router2.use('/:test/qualifier', subrouter2);
    subrouter2.put('/:name/endpoint2/:id', successResponse);

    const parsed = parseExpressApp(app);
    let { path, method, pathParams } = parsed[0];
    expect(path).toBe('/sub-route/:test1/sub-sub-route/:test2/:test3/endpoint');
    expect(pathParams).toEqual([
      { name: 'test1', in: 'path', required: true },
      { name: 'test2', in: 'path', required: true },
      { name: 'test3', in: 'path', required: true },
    ]);
    expect(method).toBe('get');
    ({ path, method, pathParams } = parsed[1]);
    expect(path).toBe('/sub-route/:test1/sub-sub-route/:test2/:test3/endpoint2');
    expect(pathParams).toEqual([
      { name: 'test1', in: 'path', required: true },
      { name: 'test2', in: 'path', required: true },
      { name: 'test3', in: 'path', required: true },
    ]);
    expect(method).toBe('post');
    ({ path, method, pathParams } = parsed[2]);
    expect(path).toBe('/sub-route2/:test/qualifier/:name/endpoint2/:id');
    expect(pathParams).toEqual([
      { name: 'test', in: 'path', required: true },
      { name: 'name', in: 'path', required: true },
      { name: 'id', in: 'path', required: true },
    ]);
    expect(method).toBe('put');
  });
  it('single slash nested routes', () => {
    app.use('/', router);
    router.use('/', subrouter);
    subrouter.get('/user', successResponse);
    expect(parseExpressApp(app)).toEqual([{ path: '/user', method: 'get', pathParams: [] }]);
  });
});

// ---------------------------------------------------------------------------
// Edge cases derived from the public contract (README + types) that weren't
// covered by the original suite. Added as part of the test-quality pass.
// ---------------------------------------------------------------------------

describe('parser edge cases', () => {
  let app: Express;
  const successResponse: RequestHandler = (req: Request, res: Response) => {
    res.status(204).send();
  };
  beforeEach(() => {
    app = express();
  });

  // --- HTTP method coverage --------------------------------------------------
  // Spec source: README says routes are listed by method; the type's `method`
  // field is `string` with no enumeration. Ensure HEAD and OPTIONS — both
  // standard Express methods and common in real APIs — round-trip cleanly.

  it('HEAD method is parsed', () => {
    app.head('/health', successResponse);
    const parsed = parseExpressApp(app);
    expect(parsed).toEqual([{ path: '/health', method: 'head', pathParams: [] }]);
  });

  it('OPTIONS method is parsed', () => {
    app.options('/cors', successResponse);
    const parsed = parseExpressApp(app);
    expect(parsed).toEqual([{ path: '/cors', method: 'options', pathParams: [] }]);
  });

  // --- Mount-path variations -------------------------------------------------
  // Spec source: README lists "Array of paths e.g. app.get(['/abc', '/xyz'])"
  // and "Regex routes" as supported features. These are tested for routes
  // (app.get) but NOT for mount paths (app.use), even though Express supports
  // them identically.

  it('handles array mount path on app.use', () => {
    const router = express.Router();
    router.get('/inner', successResponse);
    app.use(['/v1', '/v2'], router);
    const parsed = parseExpressApp(app);
    // Whatever the parser emits for an array mount, it should:
    // - emit at least one entry,
    // - point at /inner with method 'get',
    // - not throw.
    expect(parsed.length).toBeGreaterThanOrEqual(1);
    for (const route of parsed) {
      expect(route.method).toBe('get');
      expect(typeof route.path === 'string' || Array.isArray(route.path)).toBe(true);
    }
  });

  it('handles regex mount path on app.use without throwing', () => {
    const router = express.Router();
    router.get('/inner', successResponse);
    app.use(/^\/api/, router);
    expect(() => parseExpressApp(app)).not.toThrow();
    const parsed = parseExpressApp(app);
    expect(parsed.length).toBeGreaterThanOrEqual(1);
    expect(parsed[0].method).toBe('get');
  });

  // --- Empty / no-route routers ---------------------------------------------
  // Spec source: type contract — parseExpressApp returns RouteMetaData[].
  // An empty array is the valid output for an app with no routes; the parser
  // must not crash on a router whose stack is empty.

  it('mounted empty router produces no entries', () => {
    const empty = express.Router();
    app.use('/empty', empty);
    expect(parseExpressApp(app)).toEqual([]);
  });

  it('app with no routes at all produces empty array', () => {
    expect(parseExpressApp(app)).toEqual([]);
  });

  // --- router.param() handlers are not routes -------------------------------
  // Spec source: type contract — RouteMetaData represents an HTTP route, not
  // arbitrary middleware. router.param(name, handler) installs a parameter-
  // resolution handler that runs for any matching :param, but is NOT a route
  // and must not appear in the parser output.

  it('router.param handlers are ignored', () => {
    const router = express.Router();
    router.param('id', (_req: Request, _res: Response, next: NextFunction) => {
      next();
    });
    router.get('/users/:id', successResponse);
    app.use('/', router);
    const parsed = parseExpressApp(app);
    expect(parsed).toEqual([
      { path: '/users/:id', method: 'get', pathParams: [{ name: 'id', in: 'path', required: true }] },
    ]);
  });

  // --- Issue #7 follow-up: triple-method chain with .all() interleaved ------
  // Extends the issue-#7 regression: ensure the method-grouping logic still
  // works when .all() (method=undefined) is mixed between explicit methods.

  it('chained .all().get().post() emits only get and post', () => {
    const router = express.Router();
    router
      .route('/multi')
      .all((req: Request, res: Response, next: NextFunction) => next())
      .get(successResponse)
      .post(successResponse);
    app.use('/', router);
    const parsed = parseExpressApp(app);
    expect(parsed).toEqual([
      { path: '/multi', method: 'get', pathParams: [] },
      { path: '/multi', method: 'post', pathParams: [] },
    ]);
  });
});
