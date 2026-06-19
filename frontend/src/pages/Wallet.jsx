import React, { useState, useEffect } from 'react'
import api from '../api.js'

function Wallet({ accounts, selectedAccount, setSelectedAccount, refresh }) {
  const [transferTo, setTransferTo] = useState('')
  const [transferAmount, setTransferAmount] = useState('')
  const [priority, setPriority] = useState('standard')
  const [gasPrice, setGasPrice] = useState('1.0')
  const [importKey, setImportKey] = useState('')
  const [message, setMessage] = useState(null)
  const [messageType, setMessageType] = useState('success')
  const [loading, setLoading] = useState(false)
  const [feeEstimate, setFeeEstimate] = useState(null)
  const [feeLoading, setFeeLoading] = useState(false)
  const [feeError, setFeeError] = useState(null)

  const showMessage = (text, type) => {
    setMessage(text)
    setMessageType(type)
    setTimeout(() => setMessage(null), 3000)
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      estimateFee()
    }, 400)
    return () => clearTimeout(timer)
  }, [transferTo, transferAmount, priority, gasPrice, selectedAccount])

  const estimateFee = async () => {
    const amount = parseFloat(transferAmount)
    if (!transferTo.trim() || !amount || amount <= 0) {
      setFeeEstimate(null)
      setFeeError(null)
      return
    }

    setFeeLoading(true)
    setFeeError(null)
    try {
      const res = await api.estimateFee({
        tx_type: 'transfer',
        sender: selectedAccount || '',
        recipient: transferTo.trim(),
        amount: amount,
        priority: priority,
        gas_price: parseFloat(gasPrice) || 1.0
      })
      setFeeEstimate(res.data)
    } catch (err) {
      setFeeError(err.response?.data?.error || '预估失败')
      setFeeEstimate(null)
    } finally {
      setFeeLoading(false)
    }
  }

  const handleCreateAccount = async () => {
    setLoading(true)
    try {
      const res = await api.createAccount()
      showMessage(`账户创建成功！地址: ${res.data.address.slice(0, 12)}...`, 'success')
      setSelectedAccount(res.data.address)
      refresh()
    } catch (err) {
      showMessage(err.response?.data?.error || '创建失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleImportAccount = async () => {
    if (!importKey.trim()) {
      showMessage('请输入私钥', 'error')
      return
    }
    setLoading(true)
    try {
      const res = await api.importAccount(importKey.trim())
      showMessage(`账户导入成功！地址: ${res.data.address.slice(0, 12)}...`, 'success')
      setImportKey('')
      refresh()
    } catch (err) {
      showMessage(err.response?.data?.error || '导入失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleTransfer = async () => {
    if (!selectedAccount) {
      showMessage('请先选择发送账户', 'error')
      return
    }
    if (!transferTo.trim()) {
      showMessage('请输入接收地址', 'error')
      return
    }
    const amount = parseFloat(transferAmount)
    if (!amount || amount <= 0) {
      showMessage('请输入有效的金额', 'error')
      return
    }

    if (feeEstimate && !feeEstimate.can_afford) {
      showMessage(`余额不足！需要 ${feeEstimate.total_required}，仅有 ${feeEstimate.sender_balance}`, 'error')
      return
    }

    setLoading(true)
    try {
      const res = await api.createTransaction(
        selectedAccount,
        transferTo.trim(),
        amount,
        priority,
        parseFloat(gasPrice) || 1.0
      )
      showMessage(`转账成功！手续费: ${res.data.fee || '计算中'} | 哈希: ${res.data.transaction_hash.slice(0, 12)}...`, 'success')
      setTransferTo('')
      setTransferAmount('')
      setFeeEstimate(null)
      refresh()
    } catch (err) {
      showMessage(err.response?.data?.error || '转账失败', 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleQuickSelect = (address) => {
    setTransferTo(address)
  }

  const selectedAccountData = accounts.find(a => a.address === selectedAccount)
  const currentBalance = parseFloat(selectedAccountData?.balance || 0)
  const transferAmountNum = parseFloat(transferAmount) || 0
  const feeTotal = feeEstimate?.total || 0
  const totalRequired = transferAmountNum + feeTotal
  const canAfford = currentBalance >= totalRequired && totalRequired > 0

  const priorityOptions = [
    { value: 'slow', label: '🐢 Slow', desc: '经济实惠，速度最慢', color: '#4ade80' },
    { value: 'standard', label: '⚡ Standard', desc: '平衡推荐，适中速度', color: '#fbbf24' },
    { value: 'fast', label: '🚀 Fast', desc: '高优先级，最快打包', color: '#f87171' },
  ]

  return (
    <div>
      <div className="page-header">
        <h2>钱包</h2>
        <p>管理账户、查看余额、发起转账（支持手续费预估）</p>
      </div>

      {message && (
        <div className={`alert alert-${messageType}`}>{message}</div>
      )}

      <div className="row">
        <div className="col">
          <div className="card">
            <h3>
              账户列表
              <button
                className="btn btn-primary btn-sm"
                onClick={handleCreateAccount}
                disabled={loading}
              >
                + 创建账户
              </button>
            </h3>

            {accounts.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">👛</div>
                <p>暂无账户，点击上方按钮创建</p>
              </div>
            ) : (
              accounts.map((acc) => (
                <div
                  key={acc.address}
                  className={`account-card ${selectedAccount === acc.address ? 'selected' : ''}`}
                  onClick={() => setSelectedAccount(acc.address)}
                >
                  <div className="account-card-header">
                    <div>
                      <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '4px' }}>
                        {selectedAccount === acc.address ? '✓ 当前选中' : ''}
                      </div>
                      <div className="account-address">{acc.address}</div>
                    </div>
                    <div className="account-balance">{acc.balance || 0}</div>
                  </div>
                  <div className="account-actions">
                    <span className="badge badge-success">余额: {acc.balance || 0}</span>
                    <span className="badge badge-pending">Nonce: {acc.nonce || 0}</span>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleQuickSelect(acc.address)
                      }}
                    >
                      选为接收方
                    </button>
                  </div>
                </div>
              ))
            )}

            <div className="divider" />

            <h3 style={{ fontSize: '14px' }}>导入账户</h3>
            <div className="form-group">
              <label>私钥 (Hex)</label>
              <input
                type="text"
                value={importKey}
                onChange={(e) => setImportKey(e.target.value)}
                placeholder="输入私钥以导入账户..."
              />
            </div>
            <button
              className="btn btn-outline"
              onClick={handleImportAccount}
              disabled={loading}
            >
              导入账户
            </button>
          </div>
        </div>

        <div className="col">
          <div className="card">
            <h3>发起转账</h3>

            {selectedAccountData && (
              <div style={{
                padding: '16px',
                background: 'rgba(56, 189, 248, 0.05)',
                border: '1px solid #334155',
                borderRadius: '8px',
                marginBottom: '20px'
              }}>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '4px' }}>发送方</div>
                <div className="hash">{selectedAccountData.address}</div>
                <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#4ade80', fontWeight: '600' }}>
                    可用余额: {currentBalance}
                  </span>
                  {feeEstimate && totalRequired > 0 && (
                    <span style={{
                      fontSize: '12px',
                      padding: '3px 10px',
                      borderRadius: '12px',
                      background: canAfford ? 'rgba(74, 222, 128, 0.12)' : 'rgba(248, 113, 113, 0.12)',
                      color: canAfford ? '#4ade80' : '#f87171',
                      border: `1px solid ${canAfford ? 'rgba(74, 222, 128, 0.3)' : 'rgba(248, 113, 113, 0.3)'}`
                    }}>
                      {canAfford ? '✓ 余额充足' : `✗ 还差 ${(totalRequired - currentBalance).toFixed(4)}`}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="form-group">
              <label>接收地址</label>
              <input
                type="text"
                value={transferTo}
                onChange={(e) => setTransferTo(e.target.value)}
                placeholder="0x..."
              />
            </div>

            <div className="form-group">
              <label>转账金额</label>
              <input
                type="number"
                value={transferAmount}
                onChange={(e) => setTransferAmount(e.target.value)}
                placeholder="0.0"
                min="0"
                step="0.01"
              />
            </div>

            <div className="form-group">
              <label>手续费优先级</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {priorityOptions.map((opt) => (
                  <div
                    key={opt.value}
                    onClick={() => setPriority(opt.value)}
                    style={{
                      padding: '12px 10px',
                      borderRadius: '8px',
                      border: `2px solid ${priority === opt.value ? opt.color : 'rgba(148, 163, 184, 0.2)'}`,
                      background: priority === opt.value ? `${opt.color}10` : 'rgba(30, 41, 59, 0.5)',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      textAlign: 'center'
                    }}
                  >
                    <div style={{ fontWeight: '600', color: opt.color, marginBottom: '4px', fontSize: '13px' }}>
                      {opt.label}
                    </div>
                    <div style={{ fontSize: '10px', color: '#94a3b8' }}>{opt.desc}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label>
                Gas 价格系数
                <span style={{ color: '#94a3b8', fontWeight: 'normal', marginLeft: '8px', fontSize: '11px' }}>
                  (手续费 = 基础计算结果 × Gas价格)
                </span>
              </label>
              <input
                type="number"
                value={gasPrice}
                onChange={(e) => setGasPrice(e.target.value)}
                placeholder="1.0"
                min="0.1"
                step="0.1"
              />
            </div>

            {feeLoading && (
              <div style={{
                padding: '14px',
                background: 'rgba(148, 163, 184, 0.06)',
                borderRadius: '8px',
                marginBottom: '16px',
                fontSize: '13px',
                color: '#94a3b8',
                display: 'flex',
                alignItems: 'center',
                gap: '10px'
              }}>
                <div className="spinner" style={{ width: '14px', height: '14px', borderWidth: '2px' }} />
                正在计算手续费预估...
              </div>
            )}

            {feeError && !feeLoading && (
              <div style={{
                padding: '14px',
                background: 'rgba(248, 113, 113, 0.08)',
                border: '1px solid rgba(248, 113, 113, 0.25)',
                borderRadius: '8px',
                marginBottom: '16px',
                fontSize: '13px',
                color: '#f87171'
              }}>
                ⚠️ 手续费预估失败: {feeError}
              </div>
            )}

            {feeEstimate && !feeLoading && (
              <div style={{
                padding: '16px',
                background: 'rgba(167, 139, 250, 0.06)',
                border: '1px solid rgba(167, 139, 250, 0.25)',
                borderRadius: '10px',
                marginBottom: '16px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <span style={{ fontSize: '14px', fontWeight: '600', color: '#a78bfa' }}>
                    📊 手续费预估明细
                  </span>
                  {feeEstimate.packing_priority && (
                    <span className="badge badge-info" style={{ fontSize: '11px' }}>
                      队列第 {feeEstimate.packing_priority} 位
                    </span>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px', fontSize: '12px' }}>
                  {Object.entries(feeEstimate.breakdown || {}).map(([key, val]) => (
                    val != null && (
                      <div key={key} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
                        <span style={{ color: '#94a3b8' }}>{key}</span>
                        <span style={{ color: '#e2e8f0' }}>{val}</span>
                      </div>
                    )
                  ))}
                </div>

                <div style={{
                  marginTop: '12px',
                  paddingTop: '12px',
                  borderTop: '1px dashed rgba(167, 139, 250, 0.3)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                    <span style={{ color: '#94a3b8' }}>转账金额</span>
                    <span style={{ color: '#e2e8f0' }}>{transferAmountNum || 0}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                    <span style={{ color: '#94a3b8' }}>+ 手续费总计</span>
                    <span style={{ color: '#a78bfa', fontWeight: '600' }}>{feeTotal}</span>
                  </div>
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    background: 'rgba(167, 139, 250, 0.1)',
                    borderRadius: '6px',
                    fontSize: '15px',
                    fontWeight: '700'
                  }}>
                    <span style={{ color: '#e2e8f0' }}>需支付总额</span>
                    <span style={{ color: canAfford ? '#4ade80' : '#f87171' }}>
                      {totalRequired.toFixed(4)}
                    </span>
                  </div>
                </div>

                {feeEstimate.estimated_blocks != null && (
                  <div style={{ marginTop: '10px', fontSize: '11px', color: '#22d3ee' }}>
                    ⏱️ 预估约 {feeEstimate.estimated_blocks} 个区块内打包
                    {feeEstimate.pending_transactions_in_pool > 0 && ` | 当前交易池: ${feeEstimate.pending_transactions_in_pool} 笔`}
                  </div>
                )}
              </div>
            )}

            <button
              className="btn btn-primary"
              onClick={handleTransfer}
              disabled={loading || !selectedAccount || (feeEstimate && !feeEstimate.can_afford)}
            >
              {loading ? '处理中...' : (feeEstimate && !feeEstimate.can_afford ? '余额不足' : '确认转账')}
            </button>

            <div className="divider" />

            <div style={{ fontSize: '12px', color: '#94a3b8' }}>
              <strong>快捷选择:</strong>
              <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {accounts.filter(a => a.address !== selectedAccount).map((acc) => (
                  <button
                    key={acc.address}
                    className="btn btn-outline btn-sm"
                    onClick={() => handleQuickSelect(acc.address)}
                  >
                    {acc.address.slice(0, 8)}...{acc.address.slice(-6)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="card">
            <h3>注意事项</h3>
            <ul style={{ fontSize: '13px', color: '#94a3b8', lineHeight: '1.8', paddingLeft: '20px' }}>
              <li>转账会先进入待处理交易池，需要挖矿后才会被写入区块链</li>
              <li><strong style={{ color: '#e2e8f0' }}>总花费 = 转账金额 + 手续费</strong>，请确保余额充足</li>
              <li>手续费 = (基础费 + 数据费 + 优先级费) × Gas价格</li>
              <li>选择更高的优先级可提高被矿工打包的几率</li>
              <li>可以在"交易记录"中查看交易状态和实际手续费</li>
              <li>每笔交易的 nonce 会自动递增，防止重放攻击</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Wallet
