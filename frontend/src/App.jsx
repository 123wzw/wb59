import React, { useState, useEffect } from 'react'
import { Routes, Route, NavLink } from 'react-router-dom'
import Dashboard from './pages/Dashboard.jsx'
import Wallet from './pages/Wallet.jsx'
import Contracts from './pages/Contracts.jsx'
import Transactions from './pages/Transactions.jsx'
import Explorer from './pages/Explorer.jsx'
import api from './api.js'

function App() {
  const [chainInfo, setChainInfo] = useState(null)
  const [selectedAccount, setSelectedAccount] = useState(null)
  const [accounts, setAccounts] = useState([])

  const loadData = async () => {
    try {
      const [infoRes, accountsRes] = await Promise.all([
        api.getChainInfo(),
        api.getAccounts()
      ])
      setChainInfo(infoRes.data)
      setAccounts(accountsRes.data)
      if (!selectedAccount && accountsRes.data.length > 0) {
        setSelectedAccount(accountsRes.data[0].address)
      }
    } catch (err) {
      console.error('Failed to load data:', err)
    }
  }

  useEffect(() => {
    loadData()
    const interval = setInterval(loadData, 5000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h1>⛓️ 区块链沙盒</h1>
          <p>本地智能合约测试环境</p>
        </div>
        <ul className="nav">
          <li>
            <NavLink to="/" end className={({ isActive }) => isActive ? 'active' : ''}>
              <span className="nav-icon">📊</span> 仪表盘
            </NavLink>
          </li>
          <li>
            <NavLink to="/wallet" className={({ isActive }) => isActive ? 'active' : ''}>
              <span className="nav-icon">💼</span> 钱包
            </NavLink>
          </li>
          <li>
            <NavLink to="/contracts" className={({ isActive }) => isActive ? 'active' : ''}>
              <span className="nav-icon">📝</span> 合约
            </NavLink>
          </li>
          <li>
            <NavLink to="/transactions" className={({ isActive }) => isActive ? 'active' : ''}>
              <span className="nav-icon">📜</span> 交易记录
            </NavLink>
          </li>
          <li>
            <NavLink to="/explorer" className={({ isActive }) => isActive ? 'active' : ''}>
              <span className="nav-icon">🔍</span> 区块浏览器
            </NavLink>
          </li>
        </ul>

        {selectedAccount && (
          <div style={{ padding: '20px', marginTop: '20px', borderTop: '1px solid #334155' }}>
            <p style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '8px' }}>当前账户</p>
            <div style={{ fontFamily: 'monospace', fontSize: '11px', color: '#38bdf8', wordBreak: 'break-all' }}>
              {selectedAccount.slice(0, 10)}...{selectedAccount.slice(-8)}
            </div>
            {chainInfo && (
              <div style={{ marginTop: '12px', fontSize: '11px', color: '#94a3b8' }}>
                <div>区块高度: {chainInfo.length}</div>
                <div>难度: {chainInfo.difficulty}</div>
              </div>
            )}
          </div>
        )}
      </aside>

      <main className="main-content">
        <Routes>
          <Route path="/" element={
            <Dashboard
              chainInfo={chainInfo}
              selectedAccount={selectedAccount}
              refresh={loadData}
            />
          } />
          <Route path="/wallet" element={
            <Wallet
              accounts={accounts}
              selectedAccount={selectedAccount}
              setSelectedAccount={setSelectedAccount}
              refresh={loadData}
            />
          } />
          <Route path="/contracts" element={
            <Contracts
              selectedAccount={selectedAccount}
              refresh={loadData}
            />
          } />
          <Route path="/transactions" element={
            <Transactions
              selectedAccount={selectedAccount}
              refresh={loadData}
            />
          } />
          <Route path="/explorer" element={
            <Explorer />
          } />
        </Routes>
      </main>
    </div>
  )
}

export default App
