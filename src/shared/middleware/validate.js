import { AppError } from "../errors/app-error.js";
function validateBody(schema) {
    return (req, _res, next) => {
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
            next(new AppError(parsed.error.errors.map((x) => x.message).join(', '), 400));
            return;
        }
        req.body = parsed.data;
        next();
    };
}
function validateParams(schema) {
    return (req, _res, next) => {
        const parsed = schema.safeParse(req.params);
        if (!parsed.success) {
            next(new AppError(parsed.error.errors.map((x) => x.message).join(', '), 400));
            return;
        }
        req.params = parsed.data;
        next();
    };
}
function validateQuery(schema) {
    return (req, _res, next) => {
        const parsed = schema.safeParse(req.query);
        if (!parsed.success) {
            next(new AppError(parsed.error.errors.map((x) => x.message).join(', '), 400));
            return;
        }
        req.query = parsed.data;
        next();
    };
}

export { validateBody, validateParams, validateQuery };
