import { AppError } from "./app-error.js";
function errorHandler(err, _req, res, next) {
    void next;
    if (err instanceof AppError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
    }
    res.status(500).json({ error: 'Internal server error' });
}

export { errorHandler };
