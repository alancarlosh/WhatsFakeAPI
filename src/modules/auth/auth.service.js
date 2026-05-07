import { signAuthToken } from "../../shared/utils/jwt.js";
class AuthService {
    constructor(authRepository) {
        this.authRepository = authRepository;
    }
    async login(input) {
        const normalizedUsername = input.username.trim().toLowerCase();
        const existingUser = await this.authRepository.findByUsername(normalizedUsername);
        const user = existingUser ??
            (await this.authRepository.createLocal({
                username: normalizedUsername,
                name: normalizedUsername
                    .split(/\s+/)
                    .filter(Boolean)
                    .map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase())
                    .join(' '),
                password: input.password,
            }));
        const authUser = {
            id: user.id,
            username: user.username,
            name: user.name,
        };
        return {
            token: signAuthToken(authUser),
            user: authUser,
        };
    }
}

export { AuthService };
