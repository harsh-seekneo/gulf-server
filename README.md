# Gulf Server

Empty Express server scaffold for a clean modular monolith.

This repo follows the same simple backend shape used in the matrimony server: one deployable API, feature code grouped by module, shared infrastructure kept in `config`, `middlewares`, and `utils`.

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

Health check:

```http
GET /health
```

## Folder Structure

```txt
gulf-server/
  server.js
  src/
    app.js
    config/
      cors.js
      database.js
    middlewares/
      error.middleware.js
      validateRequest.middleware.js
    utils/
      ApiError.js
      ApiResponse.js
      asyncHandler.js
    modules/
      auth/
        auth.routes.js
        auth.controller.js
        auth.service.js
        auth.validation.js
        auth.model.js
      admin/
        admin.routes.js
        admin.controller.js
        admin.service.js
        admin.validation.js
        admin.model.js
```

## Modular Monolith Rules

1. One module owns one business area.
   Keep feature files inside `src/modules/<module-name>/`.

2. Every normal module should follow this shape:
   `routes`, `controller`, `service`, `validation`, and `model`.

3. Routes only define URLs and attach middleware.
   Do not put business logic in route files.

4. Controllers only handle HTTP input and output.
   They should call services and return `ApiResponse`.

5. Services contain business logic.
   Database queries, workflow rules, and cross-module orchestration belong here.

6. Models stay close to the module that owns the data.
   Do not create a global models folder unless the model is truly shared.

7. Shared code must be boring and stable.
   Put only reusable helpers in `utils`, reusable Express middleware in `middlewares`, and app setup in `config`.

8. Cross-module usage should go through services.
   Do not import another module's controller, route, or validation file.

9. Keep module APIs small.
   Export only the functions other modules really need.

10. Add a new module only when there is a clear business boundary.
    Avoid dumping unrelated features into `admin` or `auth`.

11. Keep naming consistent.
    Use `<module>.routes.js`, `<module>.controller.js`, `<module>.service.js`, `<module>.validation.js`, and `<module>.model.js`.

12. Keep files easy to scan.
    Prefer simple functions over deep abstractions until the module actually needs more structure.

13. Validation runs before controllers.
    Use `express-validator` arrays and end them with `validateRequest`.

14. Errors go through the error middleware.
    Throw `ApiError(statusCode, message)` from services/controllers when needed.

15. API versioning starts at `/api/v1`.
    Register module routes from `src/app.js`.

## Current Modules

- `auth`: Blank module files created for future implementation.
- `admin`: Blank module files created for future implementation.

These modules are intentionally blank. Add routes, controllers, services, validations, and models only when the new project requirements are finalized.
