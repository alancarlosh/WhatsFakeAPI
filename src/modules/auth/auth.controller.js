class AuthController {
    constructor(authService) {
        this.authService = authService;
        this.login = async (req, res, next) => {
            try {
                const result = await this.authService.login(req.body);
                res.status(200).json(result);
            }
            catch (err) {
                next(err);
            }
        };
    }
}

export { AuthController };
