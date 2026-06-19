import axios from 'axios'

const API_BASE = '/api'

const api = {
  health: () => axios.get(`${API_BASE}/health`),
  getChainInfo: () => axios.get(`${API_BASE}/chain/info`),
  getBlocks: () => axios.get(`${API_BASE}/chain/blocks`),
  getBlock: (index) => axios.get(`${API_BASE}/chain/blocks/${index}`),

  getAccounts: () => axios.get(`${API_BASE}/accounts`),
  createAccount: () => axios.post(`${API_BASE}/accounts`),
  importAccount: (privateKey) => axios.post(`${API_BASE}/accounts/import`, { private_key: privateKey }),
  getAccount: (address) => axios.get(`${API_BASE}/accounts/${address}`),
  getBalance: (address) => axios.get(`${API_BASE}/accounts/${address}/balance`),
  faucet: (address) => axios.post(`${API_BASE}/faucet/${address}`),

  getTransactions: (params = {}) => axios.get(`${API_BASE}/transactions`, { params }),
  getPendingTransactions: () => axios.get(`${API_BASE}/transactions/pending`),
  createTransaction: (sender, recipient, amount, priority = 'standard', gas_price = 1.0) =>
    axios.post(`${API_BASE}/transactions`, { sender, recipient, amount, priority, gas_price }),

  estimateFee: (params) => axios.post(`${API_BASE}/transactions/estimate-fee`, params),

  mine: (miner) => axios.post(`${API_BASE}/mine`, { miner }),

  getDefaultContracts: () => axios.get(`${API_BASE}/contracts/compiler/defaults`),
  compileContract: (code) => axios.post(`${API_BASE}/contracts/compile`, { code }),
  getContracts: (params = {}) => axios.get(`${API_BASE}/contracts`, { params }),
  getContract: (address) => axios.get(`${API_BASE}/contracts/${address}`),
  deployContract: (sender, code, value = 0, priority = 'standard', gas_price = 1.0) =>
    axios.post(`${API_BASE}/contracts/deploy`, { sender, code, value, priority, gas_price }),
  callContract: (sender, contractAddress, functionName, params = {}, value = 0, readonly = false, priority = 'standard', gas_price = 1.0) =>
    axios.post(`${API_BASE}/contracts/call`, {
      sender,
      contract_address: contractAddress,
      function_name: functionName,
      params,
      value,
      readonly,
      priority,
      gas_price
    }),
  getContractStorage: (address) => axios.get(`${API_BASE}/contracts/${address}/storage`),
}

export default api
