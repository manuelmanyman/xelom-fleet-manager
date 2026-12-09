// config.js - defaults for the Microsoft 365 / SharePoint connection.
// NO secrets belong here: a browser app uses a "public client" (sign-in with PKCE), the Client ID and Tenant ID are not secret.
// Everything below can also be entered in the app: menu > Microsoft 365 > SharePoint connection. Values saved there are shared with all users.
export const CONFIG = {
  tenantId: "",                                   // Directory (tenant) ID or domain; empty = any work account ("organizations")
  clientId: "",                                   // Application (client) ID of the Entra app registration (see SETUP_M365.md)
  hostname: "technoalpin0.sharepoint.com",        // taken from the SnowCat configurator file - please confirm
  sitePath: "/sites/XelomCustomerService",        // taken from the SnowCat configurator file - please confirm
  lists: { machines: "Xelom_Machines", technicians: "Xelom_Technicians" }   // lists the app creates / syncs
};
