// Allowed status moves. Who may do each move is checked in the controller.
export const TRANSITIONS = {
  Requested: ["Accepted", "Cancelled"],
  Accepted: ["On the way", "Cancelled"],
  "On the way": ["In Progress", "Cancelled"],
  "In Progress": ["Completed"],
  Completed: [],
  Cancelled: [],
};

// Only these can be set by the assigned provider
export const PROVIDER_STATUSES = ["Accepted", "On the way", "In Progress", "Completed"];
