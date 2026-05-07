import { AppError } from "../errors/app-error.js";
import { verifyAuthToken } from "../utils/jwt.js";
function extractBearerToken(authHeader) {
    if (!authHeader) {
        return null;
    }
    const [scheme, token] = authHeader.split(' ');
    if (scheme !== 'Bearer' || !token) {
        return null;
    }
    return token;
}
function authenticateHttp(req, _res, next) {
    const token = extractBearerToken(req.header('Authorization'));
    if (!token) {
        next(new AppError('Unauthorized', 401));
        return;
    }
    try {
        req.user = verifyAuthToken(token);
        next();
    }
    catch {
        next(new AppError('Invalid token', 401));
    }
}

export { authenticateHttp };
