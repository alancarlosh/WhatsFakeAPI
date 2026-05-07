import jsonwebtoken from "jsonwebtoken";
import { env } from "../../config/env.js";
function signAuthToken(user) {
    return jsonwebtoken.sign({
        username: user.username,
        name: user.name,
    }, env.JWT_SECRET, {
        subject: user.id,
        expiresIn: env.JWT_EXPIRES_IN,
    });
}
function verifyAuthToken(token) {
    const decoded = jsonwebtoken.verify(token, env.JWT_SECRET);
    return {
        id: decoded.sub,
        username: decoded.username,
        name: decoded.name,
    };
}

export { signAuthToken, verifyAuthToken };
