const protectedRouter = express.Router();
protectedRouter.get('/', leadController.getMyLeads);
 
module.exports = { publicRouter, protectedRouter };