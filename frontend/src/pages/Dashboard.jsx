import React, { useState, useEffect } from 'react'
import api from '../api.js'

function Dashboard({ chainInfo, selectedAccount, refresh }) {
  const [pendingTxs, setPendingTxs] = useState([])
  const [mining, setMining] = useState(false)
  const [message, setMessage] = useState(null)
  const [messageType, setMessageType] = useState('success')

  const loadPending = async () => {
    try {
      const res = await api.getPendingTransactions()
      setPendingTxs(res.data)
    } catch (err) {
      console.error('Failed to load pending:', err)
    }
  }

  useEffect(() => {
    loadPending()
    const interval = setInterval(loadPending, 3000)
    return () => clearInterval(interval)
  }, [])

  const handleMine = async () => {
    if (!selectedAccount) {
      showMessage('请先选择一个账户', 'error')
      return
    }
    setMining(true)
    try {
      const res = await api.mine(selectedAccount)
      showMessage(`区块已挖出！奖励 ${res.data.reward} 代币`, 'success')
      refresh()
      loadPending()
    } catch (err) {
      showMessage(err.response?.data?.error || '挖矿失败', 'error')
    } finally {
      setMining(false)
    }
  }

  const handleFaucet = async () => {
    if (!selectedAccount) {
      showMessage('请先选择一个账户', 'error')
      return
    }
    try {
      const res = await api.faucet(selectedAccount)
      showMessage(`已获取 ${res.data.amount} 测试代币`, 'success')
      refresh()
    } catch (err) {
      showMessage(err.response?.data?.error || '领取失败', 'error')
    }
  }

  const showMessage = (text, type) => {
    setMessage(text)
    setMessageType(type)
    setTimeout(() => setMessage(null), 3000)
  }

  const currentAccount = chainInfo?.last_block?.miner

  return (
    <div>
      <div className="page-header">
        <h2>仪表盘</h2>
        <p>区块链网络概览和快速操作</p>
      </div>

      {message && (
        <div className={`alert alert-${messageType}`}>{message}</div>
      )}

      {chainInfo && (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="label">区块高度</div>
            <div className="value">{chainInfo.length}</div>
          </div>
          <div className="stat-card">
            <div className="label">待处理交易</div>
            <div className="value warning">{chainInfo.pending_txs}</div>
          </div>
          <div className="stat-card">
            <div className="label">挖矿难度</div>
            <div className="value">{chainInfo.difficulty}</div>
          </div>
          <div className="stat-card">
            <div className="label">区块奖励</div>
            <div className="value success">{chainInfo.reward}</div>
          </div>
        </div>
      )}

      <div className="row">
        <div className="col">
          <div className="card">
            <h3>快速操作</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <button
                className="btn btn-success"
                onClick={handleMine}
                disabled={mining || !selectedAccount || (chainInfo?.pending_txs === 0)}
              >
                {mining ? '⛏️ 挖矿中...' : '⛏️ 挖出区块'}
              </button>
              <button
                className="btn btn-warning"
                onClick={handleFaucet}
                disabled={!selectedAccount}
              >
                💰 领取测试代币 (100)
              </button>
            </div>
          </div>
        </div>

        <div className="col">
          <div className="card">
            <h3>最新区块</h3>
            {chainInfo?.last_block && (
              <div>
                <div className="form-group">
                  <label>区块哈希</label>
                  <div className="hash">{chainInfo.last_block.hash}</div>
                </div>
                <div className="form-group">
                  <label>前一区块哈希</label>
                  <div className="hash">{chainInfo.last_block.previous_hash}</div>
                </div>
                <div className="row">
                  <div className="col">
                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>Nonce</div>
                    <div style={{ color: '#f1f5f9', fontSize: '16px' }}>{chainInfo.last_block.nonce}</div>
                  </div>
                  <div className="col">
                    <div style={{ fontSize: '12px', color: '#94a3b8' }}>交易数</div>
                    <div style={{ color: '#f1f5f9', fontSize: '16px' }}>{chainInfo.last_block.transactions?.length || 0}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <h3>待处理交易池 ({pendingTxs.length})</h3>
        {pendingTxs.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">📭</div>
            <p>暂无待处理交易</p>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>类型</th>
                <th>发送者</th>
                <th>接收者</th>
                <th>金额</th>
              </tr>
            </thead>
            <tbody>
              {pendingTxs.map((tx, idx) => (
                <tr key={idx}>
                  <td>
                    <span className={`tx-type ${tx.tx_type}`}>{tx.tx_type}</span>
                  </td>
                  <td><span className="hash">{tx.sender.slice(0, 12)}...</span></td>
                  <td><span className="hash">{tx.recipient.slice(0, 12)}...</span></td>
                  <td style={{ color: '#4ade80' }}>{tx.amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

export default Dashboard
