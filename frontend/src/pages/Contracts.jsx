import React, { useState, useEffect } from 'react'
import api from '../api.js'

function Contracts({ selectedAccount, refresh }) {
  const [activeTab, setActiveTab] = useState('deploy')
  const [contractCode, setContractCode] = useState('')
  const [contracts, setContracts] = useState([])
  const [selectedContract, setSelectedContract] = useState(null)
  const [defaultContracts, setDefaultContracts] = useState({})
  const [deployValue, setDeployValue] = useState('0')
  const [deployPriority, setDeployPriority] = useState('standard')
  const [deployGasPrice, setDeployGasPrice] = useState('1.0')
  const [message, setMessage] = useState(null)
  const [messageType, setMessageType] = useState('success')
  const [loading, setLoading] = useState(false)
  const [functionParams, setFunctionParams] = useState({})
  const [functionPriority, setFunctionPriority] = useState({})
  const [callResults, setCallResults] = useState({})
  const [contractSearch, setContractSearch] = useState('')
  const [deployFeeEstimate, setDeployFeeEstimate] = useState(null)
  const [deployFeeLoading, setDeployFeeLoading] = useState(false)

  const showMessage = (text, type) => {
    setMessage(text)
    setMessageType(type)
    setTimeout(() => setMessage(null), 4000)
  }

  useEffect(() => {
    loadData()
  }, [])

  useEffect(() => {
    if (activeTab === 'list') {
      loadContracts()
    }
  }, [activeTab])

  useEffect(() => {
    const timer = setTimeout(() => {
      estimateDeployFee()
    }, 500)
    return () => clearTimeout(timer)
  }, [contractCode, deployPriority, deployGasPrice, selectedAccount, deployValue])

  const loadData = async () => {
    try {
      const res = await api.getDefaultContracts()
      setDefaultContracts(res.data)
      if (res.data.simpleStorage) {
        setContractCode(res.data.simpleStorage)
      }
    } catch (err) {
      console.error('Failed to load defaults:', err)
    }
    loadContracts()
  }

  const loadContracts = async () => {
    try {
      const params = {}
      if (contractSearch.trim()) params.search = contractSearch.trim()
      const res = await api.getContracts(params)
      setContracts(res.data)
    } catch (err) {
      console.error('Failed to load contracts:', err)
    }
  }

  const estimateDeployFee = async () => {
    if (!contractCode.trim()) {
      setDeployFeeEstimate(null)
      return
    }
    setDeployFeeLoading(true)
    try {
      const res = await api.estimateFee({
        tx_type: 'deploy_contract',
        sender: selectedAccount || '',
        code: contractCode.trim(),
        value: parseFloat(deployValue) || 0,
        priority: deployPriority,
        gas_price: parseFloat(deployGasPrice) || 1.0
      })
      setDeployFeeEstimate(res.data)
    } catch (err) {
      setDeployFeeEstimate(null)
    } finally {
      setDeployFeeLoading(false)
    }
  }

  const loadContractDetail = async (address) => {
    try {
      const res = await api.getContract(address)
      setSelectedContract(res.data)
      setFunctionParams({})
      setFunctionPriority({})
      setCallResults({})
    } catch (err) {
      showMessage(err.response?.data?.error || '加载合约失败', 'error')
    }
  }

  const handleSelectTemplate = (code) => {
    setContractCode(code)
  }

  const handleDeploy = async () => {
    if (!selectedAccount) {
      showMessage('请先选择一个账户', 'error')
      return
    }
    if (!contractCode.trim()) {
      showMessage('请输入合约代码', 'error')
      return
    }

    setLoading(true)
    try {
      const value = parseFloat(deployValue) || 0
      const res = await api.deployContract(
        selectedAccount,
        contractCode.trim(),
        value,
        deployPriority,
        parseFloat(deployGasPrice) || 1.0
      )
      showMessage(`合约部署成功！手续费: ${res.data.fee || '计算中'} | 地址: ${res.data.contract_address.slice(0, 16)}...`, 'success')
      loadContracts()
      refresh()
    } catch (err) {
      showMessage(err.response?.data?.error || '部署失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleCallFunction = async (funcName, funcData, readonly) => {
    if (!selectedAccount) {
      showMessage('请先选择一个账户', 'error')
      return
    }

    const params = functionParams[funcName] || {}
    for (const param of funcData.params || []) {
      if (params[param.name] === undefined || params[param.name] === '') {
        showMessage(`请填写参数: ${param.name}`, 'error')
        return
      }
      if (param.type === 'uint256') {
        params[param.name] = parseInt(params[param.name])
      }
    }

    const priority = functionPriority[funcName] || 'standard'

    try {
      const res = await api.callContract(
        selectedAccount,
        selectedContract.address,
        funcName,
        params,
        0,
        readonly,
        priority,
        1.0
      )

      if (readonly) {
        setCallResults(prev => ({
          ...prev,
          [funcName]: res.data.result
        }))
        showMessage(`调用成功！结果: ${res.data.result}`, 'success')
      } else {
        showMessage(`交易已提交！手续费: ${res.data.fee || '计算中'} | 哈希: ${res.data.transaction_hash.slice(0, 12)}...`, 'success')
      }

      loadContractDetail(selectedContract.address)
      refresh()
    } catch (err) {
      showMessage(err.response?.data?.error || '调用失败', 'error')
    }
  }

  const isReadonly = (funcData) => {
    return funcData.modifiers?.includes('view') || funcData.modifiers?.includes('pure')
  }

  const priorityOptions = [
    { value: 'slow', label: '🐢 Slow', desc: '经济', color: '#4ade80' },
    { value: 'standard', label: '⚡ Standard', desc: '推荐', color: '#fbbf24' },
    { value: 'fast', label: '🚀 Fast', desc: '最快', color: '#f87171' },
  ]

  const PrioritySelector = ({ value, onChange, compact = false }) => (
    <div style={{ display: 'flex', gap: compact ? '4px' : '8px' }}>
      {priorityOptions.map((opt) => (
        <div
          key={opt.value}
          onClick={() => onChange(opt.value)}
          style={{
            padding: compact ? '6px 8px' : '10px 8px',
            borderRadius: '6px',
            border: `2px solid ${value === opt.value ? opt.color : 'rgba(148, 163, 184, 0.2)'}`,
            background: value === opt.value ? `${opt.color}10` : 'rgba(30, 41, 59, 0.5)',
            cursor: 'pointer',
            transition: 'all 0.2s',
            textAlign: 'center',
            flex: 1
          }}
        >
          <div style={{ fontWeight: '600', color: opt.color, fontSize: compact ? '11px' : '12px' }}>
            {opt.label}
          </div>
          {!compact && (
            <div style={{ fontSize: '10px', color: '#94a3b8' }}>{opt.desc}</div>
          )}
        </div>
      ))}
    </div>
  )

  return (
    <div>
      <div className="page-header">
        <h2>智能合约</h2>
        <p>部署和调用智能合约（支持手续费预估）</p>
      </div>

      {message && (
        <div className={`alert alert-${messageType}`}>{message}</div>
      )}

      <div className="tabs">
        <button
          className={`tab ${activeTab === 'deploy' ? 'active' : ''}`}
          onClick={() => setActiveTab('deploy')}
        >
          部署合约
        </button>
        <button
          className={`tab ${activeTab === 'list' ? 'active' : ''}`}
          onClick={() => setActiveTab('list')}
        >
          已部署合约 ({contracts.length})
        </button>
      </div>

      {activeTab === 'deploy' && (
        <div className="row">
          <div className="col">
            <div className="card">
              <h3>合约模板</h3>
              <div
                className="contract-template"
                onClick={() => handleSelectTemplate(defaultContracts.simpleStorage)}
              >
                <div className="contract-template-name">SimpleStorage</div>
                <div className="contract-template-desc">基础的存储合约，支持 set/get 数值</div>
              </div>
              <div
                className="contract-template"
                onClick={() => handleSelectTemplate(defaultContracts.nameRegistry)}
              >
                <div className="contract-template-name">NameRegistry</div>
                <div className="contract-template-desc">名称注册合约，存储名称和所有者</div>
              </div>
              <div
                className="contract-template"
                onClick={() => handleSelectTemplate(defaultContracts.piggyBank)}
              >
                <div className="contract-template-name">PiggyBank</div>
                <div className="contract-template-desc">存钱罐合约，可以存款和查询余额</div>
              </div>

              <div className="divider" />

              <h3 style={{ fontSize: '14px' }}>支持的语法</h3>
              <ul style={{ fontSize: '12px', color: '#94a3b8', lineHeight: '1.8', paddingLeft: '20px' }}>
                <li><code style={{ color: '#38bdf8' }}>contract Name {'{...}'}</code> - 合约定义</li>
                <li><code style={{ color: '#38bdf8' }}>function name(params) {'{...}'}</code> - 函数定义</li>
                <li><code style={{ color: '#38bdf8' }}>storage["key"] = value</code> - 存储数据</li>
                <li><code style={{ color: '#38bdf8' }}>return storage["key"]</code> - 返回数据</li>
                <li><code style={{ color: '#38bdf8' }}>msg.sender</code> - 调用者地址</li>
                <li><code style={{ color: '#38bdf8' }}>msg.value</code> - 转账金额</li>
                <li><code style={{ color: '#38bdf8' }}>view / pure</code> - 只读函数修饰符</li>
              </ul>

              <div className="divider" />
              <h3 style={{ fontSize: '14px' }}>手续费说明</h3>
              <div style={{ fontSize: '12px', color: '#94a3b8', lineHeight: '1.7' }}>
                <p style={{ margin: '6px 0' }}>• <strong style={{ color: '#e2e8f0' }}>基础费</strong>: 部署合约 1.0，调用合约 0.2</p>
                <p style={{ margin: '6px 0' }}>• <strong style={{ color: '#e2e8f0' }}>数据费</strong>: {FeeModel ? '' : '按代码大小计算'}</p>
                <p style={{ margin: '6px 0' }}>• <strong style={{ color: '#e2e8f0' }}>复杂度费</strong>: 按opcode数量和函数数量计算</p>
                <p style={{ margin: '6px 0' }}>• 手续费 = (基础费 + 数据费 + 优先级费 + 复杂度费) × Gas价格</p>
              </div>
            </div>
          </div>

          <div className="col">
            <div className="card">
              <h3>
                合约代码
                {selectedAccount && (
                  <span className="badge badge-success">
                    使用: {selectedAccount.slice(0, 8)}...
                  </span>
                )}
              </h3>
              <div className="form-group">
                <textarea
                  value={contractCode}
                  onChange={(e) => setContractCode(e.target.value)}
                  placeholder="输入 Solidity 风格的合约代码..."
                  style={{ minHeight: '220px' }}
                />
              </div>

              <div className="form-group">
                <label>部署时转账金额 (可选)</label>
                <input
                  type="number"
                  value={deployValue}
                  onChange={(e) => setDeployValue(e.target.value)}
                  placeholder="0"
                  min="0"
                />
              </div>

              <div className="form-group">
                <label>手续费优先级</label>
                <PrioritySelector value={deployPriority} onChange={setDeployPriority} />
              </div>

              <div className="form-group">
                <label>Gas 价格系数</label>
                <input
                  type="number"
                  value={deployGasPrice}
                  onChange={(e) => setDeployGasPrice(e.target.value)}
                  placeholder="1.0"
                  min="0.1"
                  step="0.1"
                />
              </div>

              {deployFeeLoading && (
                <div style={{
                  padding: '12px',
                  background: 'rgba(148, 163, 184, 0.06)',
                  borderRadius: '8px',
                  marginBottom: '16px',
                  fontSize: '12px',
                  color: '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px'
                }}>
                  <div className="spinner" style={{ width: '12px', height: '12px', borderWidth: '2px' }} />
                  正在计算部署手续费...
                </div>
              )}

              {deployFeeEstimate && !deployFeeLoading && (
                <div style={{
                  padding: '14px',
                  background: 'rgba(167, 139, 250, 0.06)',
                  border: '1px solid rgba(167, 139, 250, 0.25)',
                  borderRadius: '8px',
                  marginBottom: '16px',
                  fontSize: '12px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontWeight: '600', color: '#a78bfa' }}>📊 部署手续费预估</span>
                    <span style={{
                      padding: '3px 10px',
                      borderRadius: '12px',
                      background: deployFeeEstimate.can_afford ? 'rgba(74, 222, 128, 0.12)' : 'rgba(248, 113, 113, 0.12)',
                      color: deployFeeEstimate.can_afford ? '#4ade80' : '#f87171',
                      fontSize: '11px'
                    }}>
                      {deployFeeEstimate.can_afford ? '✓ 余额充足' : '✗ 余额不足'}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px' }}>
                    {Object.entries(deployFeeEstimate.breakdown || {}).map(([k, v]) => (
                      v != null && (
                        <div key={k} style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: '#94a3b8' }}>{k}</span>
                          <span style={{ color: '#e2e8f0' }}>{v}</span>
                        </div>
                      )
                    ))}
                  </div>
                  <div style={{
                    marginTop: '10px',
                    paddingTop: '10px',
                    borderTop: '1px dashed rgba(167, 139, 250, 0.3)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '14px',
                    fontWeight: '700'
                  }}>
                    <span style={{ color: '#e2e8f0' }}>总手续费</span>
                    <span style={{ color: '#a78bfa' }}>{deployFeeEstimate.total}</span>
                  </div>
                  {deployFeeEstimate.opcode_count > 0 && (
                    <div style={{ marginTop: '6px', fontSize: '11px', color: '#22d3ee' }}>
                      Opcode: {deployFeeEstimate.opcode_count} 个 | 数据: {deployFeeEstimate.data_size_kb?.toFixed(4)} KB
                    </div>
                  )}
                </div>
              )}

              <button
                className="btn btn-primary"
                onClick={handleDeploy}
                disabled={loading || !selectedAccount || (deployFeeEstimate && !deployFeeEstimate.can_afford)}
              >
                {loading ? '部署中...' : (deployFeeEstimate && !deployFeeEstimate.can_afford ? '余额不足' : '🚀 部署合约')}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'list' && (
        <div>
          {contracts.length === 0 && !contractSearch ? (
            <div className="card">
              <div className="empty-state">
                <div className="empty-state-icon">📝</div>
                <p>暂无已部署的合约</p>
                <button
                  className="btn btn-primary"
                  onClick={() => setActiveTab('deploy')}
                  style={{ marginTop: '16px' }}
                >
                  部署第一个合约
                </button>
              </div>
            </div>
          ) : (
            <div className="row">
              <div className="col" style={{ minWidth: '300px', maxWidth: '420px' }}>
                <div className="card">
                  <h3>
                    合约列表
                    {contractSearch && <span className="badge badge-info">搜索中</span>}
                  </h3>
                  <div className="form-group" style={{ marginBottom: '16px' }}>
                    <input
                      type="text"
                      className="input"
                      placeholder="🔍 搜索合约名/地址/部署者..."
                      value={contractSearch}
                      onChange={(e) => setContractSearch(e.target.value)}
                      onKeyUp={(e) => e.key === 'Enter' && loadContracts()}
                    />
                  </div>
                  {contractSearch && (
                    <button
                      className="btn btn-sm btn-outline"
                      style={{ marginBottom: '12px', width: '100%' }}
                      onClick={() => { setContractSearch(''); loadContracts() }}
                    >
                      清除搜索
                    </button>
                  )}
                  {contracts.length === 0 ? (
                    <div className="empty-state" style={{ padding: '20px' }}>
                      <div className="empty-state-icon">🔍</div>
                      <p style={{ fontSize: '13px' }}>没有匹配的合约</p>
                    </div>
                  ) : (
                    contracts.map((c) => (
                      <div
                        key={c.address}
                        className={`account-card ${selectedContract?.address === c.address ? 'selected' : ''}`}
                        onClick={() => loadContractDetail(c.address)}
                      >
                        <div style={{ fontWeight: '500', color: '#f1f5f9', marginBottom: '4px' }}>
                          {c.contract_name}
                        </div>
                        <div className="hash">{c.address}</div>
                        <div style={{ marginTop: '8px', fontSize: '12px', color: '#94a3b8' }}>
                          余额: {c.balance} | 部署者: {c.deployer?.slice(0, 8)}...
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="col">
                {selectedContract ? (
                  <div>
                    <div className="card">
                      <h3>
                        {selectedContract.contract_name}
                        <span className="badge badge-success">余额: {selectedContract.balance}</span>
                      </h3>
                      <div className="form-group">
                        <label>合约地址</label>
                        <div className="hash">{selectedContract.address}</div>
                      </div>
                      <div className="form-group">
                        <label>部署者</label>
                        <div className="hash">{selectedContract.deployer}</div>
                      </div>
                    </div>

                    <div className="card">
                      <h3>合约代码</h3>
                      <div className="code-block">
                        <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                          {selectedContract.source_code}
                        </pre>
                      </div>
                    </div>

                    <div className="card">
                      <h3>存储状态</h3>
                      {Object.keys(selectedContract.storage || {}).length === 0 ? (
                        <p style={{ color: '#64748b', fontSize: '13px' }}>暂无存储数据</p>
                      ) : (
                        <div className="storage-grid">
                          {Object.entries(selectedContract.storage).map(([key, value]) => (
                            <div key={key} className="storage-item">
                              <div className="storage-key">{key}</div>
                              <div className="storage-value">{String(value)}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="card">
                      <h3>调用函数</h3>
                      <div className="functions-list">
                        {Object.entries(selectedContract.functions || {}).map(([funcName, funcData]) => {
                          const readonly = isReadonly(funcData)
                          const priority = functionPriority[funcName] || 'standard'
                          return (
                            <div key={funcName} className="function-item">
                              <div className="function-header">
                                <div>
                                  <span className="function-name">{funcName}</span>
                                  <span style={{
                                    marginLeft: '8px',
                                    fontSize: '11px',
                                    color: readonly ? '#4ade80' : '#fbbf24'
                                  }}>
                                    {readonly ? 'view (免手续费)' : 'state-changing'}
                                  </span>
                                </div>
                                <button
                                  className={`btn ${readonly ? 'btn-outline' : 'btn-primary'} btn-sm`}
                                  onClick={() => handleCallFunction(funcName, funcData, readonly)}
                                  disabled={!selectedAccount}
                                >
                                  {readonly ? '查询' : '执行'}
                                </button>
                              </div>

                              {(funcData.params || []).length > 0 && (
                                <div className="function-params">
                                  {funcData.params.map((param) => (
                                    <div key={param.name} className="form-group" style={{ marginBottom: '8px' }}>
                                      <label>{param.name} ({param.type})</label>
                                      <input
                                        type={param.type === 'uint256' ? 'number' : 'text'}
                                        value={functionParams[funcName]?.[param.name] || ''}
                                        onChange={(e) => setFunctionParams(prev => ({
                                          ...prev,
                                          [funcName]: {
                                            ...prev[funcName],
                                            [param.name]: e.target.value
                                          }
                                        }))}
                                        placeholder={param.type}
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}

                              {!readonly && (
                                <div style={{ marginBottom: '10px' }}>
                                  <div style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '6px' }}>
                                    手续费优先级:
                                  </div>
                                  <PrioritySelector
                                    value={priority}
                                    onChange={(v) => setFunctionPriority(prev => ({ ...prev, [funcName]: v }))}
                                    compact={true}
                                  />
                                </div>
                              )}

                              {callResults[funcName] !== undefined && (
                                <div className="alert alert-info">
                                  结果: <strong>{String(callResults[funcName])}</strong>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="card">
                    <div className="empty-state">
                      <div className="empty-state-icon">👆</div>
                      <p>选择一个合约查看详情</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default Contracts
